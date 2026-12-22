import type { IncomingMessage, Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { consumeWsTicketInfo, extractToken, lookupUserByToken } from './auth';
import { db } from './db';

interface ClientMeta {
  userId: number;
  displayName?: string;
  socket: WebSocket;
}

const clientsByUser = new Map<number, Set<WebSocket>>();
const wsMeta = new WeakMap<WebSocket, ClientMeta>();

export function getOnlineUserIds(): Set<number> {
  const online = new Set<number>();
  for (const [userId, sockets] of clientsByUser.entries()) {
    if (sockets.size > 0) online.add(userId);
  }
  return online;
}

export function emitToUser(userId: number, event: string, payload: unknown): void {
  const sockets = clientsByUser.get(userId);
  if (!sockets || sockets.size === 0) return;
  const serialized = JSON.stringify({ event, payload, at: Date.now() });
  for (const ws of sockets) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(serialized);
    }
  }
}

export function emitToUsers(userIds: Iterable<number>, event: string, payload: unknown): void {
  const seen = new Set<number>();
  for (const id of userIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    emitToUser(id, event, payload);
  }
}

export function broadcastPresence(): void {
  const onlineUserIds = Array.from(getOnlineUserIds());
  const msg = JSON.stringify({ event: 'presence:update', payload: { onlineUserIds }, at: Date.now() });
  for (const sockets of clientsByUser.values()) {
    for (const ws of sockets) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(msg);
      }
    }
  }
}

export function broadcastAll(event: string, payload: unknown): void {
  const msg = JSON.stringify({ event, payload, at: Date.now() });
  for (const sockets of clientsByUser.values()) {
    for (const ws of sockets) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(msg);
      }
    }
  }
}

function authenticateUpgrade(req: IncomingMessage): { userId: number; displayName?: string } | null {
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    const ticket = url.searchParams.get('ticket');
    if (ticket) {
      const info = consumeWsTicketInfo(ticket);
      if (info) return info;
    }
  } catch {
    // Ignore malformed URL
  }
  const { token } = extractToken({ headers: req.headers });
  if (!token) return null;
  const found = lookupUserByToken(token);
  return found ? { userId: found.user.id, displayName: found.user.name } : null;
}

const CALL_SIGNAL_EVENTS = new Set([
  'call:ring',
  'call:accept',
  'call:reject',
  'call:offer',
  'call:answer',
  'call:ice',
  'call:end',
]);

function areUsersBlocked(userA: number, userB: number): boolean {
  const rows = db
    .prepare('SELECT id, blocked_user_ids_json FROM users WHERE id IN (?, ?)')
    .all(userA, userB) as Array<{ id: number; blocked_user_ids_json: string }>;
  for (const row of rows) {
    try {
      const blocked = JSON.parse(row.blocked_user_ids_json) as number[];
      if (row.id === userA && blocked.includes(userB)) return true;
      if (row.id === userB && blocked.includes(userA)) return true;
    } catch {
      // Ignore invalid JSON
    }
  }
  return false;
}

export function attachRealtimeServer(server: HttpServer): WebSocketServer {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws, req) => {
    const authInfo = authenticateUpgrade(req);
    if (!authInfo) {
      ws.close(1008, 'Authentication required');
      return;
    }
    const { userId, displayName } = authInfo;

    let bucket = clientsByUser.get(userId);
    if (!bucket) {
      bucket = new Set();
      clientsByUser.set(userId, bucket);
    }
    bucket.add(ws);
    wsMeta.set(ws, { userId, displayName, socket: ws });

    ws.send(
      JSON.stringify({
        event: 'connected',
        payload: { userId, onlineUserIds: Array.from(getOnlineUserIds()) },
        at: Date.now(),
      })
    );
    broadcastPresence();

    ws.on('message', (raw) => {
      try {
        const parsed = JSON.parse(String(raw)) as {
          event?: string;
          targetUserId?: number;
          payload?: Record<string, unknown>;
        };
        if (!parsed || typeof parsed.event !== 'string') return;
        const meta = wsMeta.get(ws);
        if (!meta) return;

        if (parsed.event === 'ping') {
          ws.send(JSON.stringify({ event: 'pong', payload: {}, at: Date.now() }));
          return;
        }

        // Real-time WebRTC audio/video signaling & typing indicators between users
        if (CALL_SIGNAL_EVENTS.has(parsed.event) || parsed.event === 'chat:typing') {
          const targetId = Number(parsed.targetUserId);
          if (!Number.isInteger(targetId) || targetId <= 0 || targetId === meta.userId) return;
          if (areUsersBlocked(meta.userId, targetId)) {
            if (parsed.event === 'call:ring') {
              emitToUser(meta.userId, 'call:unavailable', {
                fromUserId: targetId,
                reason: 'blocked',
              });
            }
            return;
          }

          let senderName = meta.displayName;
          if (!senderName) {
            const senderRow = db.prepare('SELECT name FROM users WHERE id = ?').get(meta.userId) as
              | { name: string }
              | undefined;
            senderName = senderRow?.name;
          }
          if (!senderName && typeof parsed.payload?.fromName === 'string') {
            senderName = parsed.payload.fromName.slice(0, 80);
          }

          if (parsed.event === 'call:ring') {
            const targetSockets = clientsByUser.get(targetId);
            const isOnline =
              Boolean(targetSockets) &&
              Array.from(targetSockets!).some((sock) => sock.readyState === WebSocket.OPEN);
            if (!isOnline) {
              emitToUser(meta.userId, 'call:unavailable', {
                fromUserId: targetId,
                reason: 'offline',
              });
              return;
            }
            emitToUser(targetId, 'call:ring', {
              ...(parsed.payload || {}),
              fromUserId: meta.userId,
              fromName: senderName || 'Member',
            });
            emitToUser(meta.userId, 'call:ringing', {
              fromUserId: targetId,
            });
            return;
          }

          emitToUser(targetId, parsed.event, {
            ...(parsed.payload || {}),
            fromUserId: meta.userId,
            fromName: senderName || 'Member',
          });
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    const cleanup = () => {
      const meta = wsMeta.get(ws);
      if (!meta) return;
      const set = clientsByUser.get(meta.userId);
      if (set) {
        set.delete(ws);
        if (set.size === 0) clientsByUser.delete(meta.userId);
      }
      broadcastPresence();
    };

    ws.on('close', cleanup);
    ws.on('error', cleanup);
  });

  // Periodic heartbeat keeps proxy connections alive
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.ping();
      }
    }
  }, 25_000);

  wss.on('close', () => clearInterval(heartbeat));

  return wss;
}
