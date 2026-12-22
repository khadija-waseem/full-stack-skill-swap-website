import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db, hashToken, mapUserRow, type UserRow } from './db';
import type { User } from '../src/types/skillswap';

export const SESSION_COOKIE_NAME = 'ss_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

export interface AuthenticatedRequest extends Request {
  authUser?: User;
  authUserRow?: UserRow;
  authTokenHash?: string;
}

export function parseCookies(cookieHeader?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key) {
      out[key] = decodeURIComponent(value);
    }
  }
  return out;
}

export function extractToken(req: { headers: Record<string, string | string[] | undefined> }): {
  token: string | null;
  viaCookie: boolean;
} {
  const authHeader = req.headers['authorization'];
  const authValue = Array.isArray(authHeader) ? authHeader[0] : authHeader;
  if (authValue && authValue.startsWith('Bearer ')) {
    const token = authValue.slice(7).trim();
    if (token) return { token, viaCookie: false };
  }
  const cookieHeader = req.headers['cookie'];
  const cookies = parseCookies(Array.isArray(cookieHeader) ? cookieHeader.join('; ') : cookieHeader);
  if (cookies[SESSION_COOKIE_NAME]) {
    return { token: cookies[SESSION_COOKIE_NAME], viaCookie: true };
  }
  return { token: null, viaCookie: false };
}

export function issueSession(userId: number): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const now = Date.now();
  db.prepare('DELETE FROM auth_sessions WHERE expires_at < ?').run(now);
  db.prepare(
    'INSERT INTO auth_sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
  ).run(tokenHash, userId, now + SESSION_TTL_MS, now);
  return rawToken;
}

export function revokeSession(tokenHash?: string): void {
  if (!tokenHash) return;
  db.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').run(tokenHash);
}

export function lookupUserByToken(rawToken: string): { user: User; row: UserRow; tokenHash: string } | null {
  const tokenHash = hashToken(rawToken);
  const sessionRow = db
    .prepare(
      `SELECT u.*, s.expires_at
       FROM auth_sessions s
       INNER JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as (UserRow & { expires_at: number }) | undefined;

  if (!sessionRow) return null;
  if (sessionRow.expires_at < Date.now()) {
    db.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }
  if (!sessionRow.active) return null;
  return { user: mapUserRow(sessionRow), row: sessionRow, tokenHash };
}

function isHttpsRequest(req: Request): boolean {
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') {
    return true;
  }
  return req.secure;
}

export function setSessionCookie(req: Request, res: Response, rawToken: string): void {
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    `Max-Age=${maxAge}`,
    'HttpOnly',
  ];
  if (isHttpsRequest(req)) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const parts = [`${SESSION_COOKIE_NAME}=`, 'Path=/', 'Max-Age=0', 'HttpOnly'];
  if (isHttpsRequest(req)) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function isTrustedOrigin(req: Request): boolean {
  const customHeader = req.headers['x-requested-with'];
  if (customHeader === 'SkillSwap') return true;
  const origin = req.headers['origin'];
  if (!origin || typeof origin !== 'string') return false;
  try {
    const originHost = new URL(origin).host;
    const forwardedHost = req.headers['x-forwarded-host'];
    const hostHeader = Array.isArray(forwardedHost)
      ? forwardedHost[0]
      : forwardedHost || req.headers['host'];
    return Boolean(hostHeader && originHost === hostHeader.split(',')[0].trim());
  } catch {
    return false;
  }
}

export function attachOptionalAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const { token } = extractToken(req);
  if (token) {
    const found = lookupUserByToken(token);
    if (found) {
      req.authUser = found.user;
      req.authUserRow = found.row;
      req.authTokenHash = found.tokenHash;
    }
  }
  next();
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const { token, viaCookie } = extractToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const mutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase());
  if (viaCookie && mutating && !isTrustedOrigin(req)) {
    res.status(403).json({ error: 'Request origin check failed.' });
    return;
  }
  const found = lookupUserByToken(token);
  if (!found) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  req.authUser = found.user;
  req.authUserRow = found.row;
  req.authTokenHash = found.tokenHash;
  next();
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (req.authUser?.role !== 'admin') {
      res.status(403).json({ error: 'Administrator access required.' });
      return;
    }
    next();
  });
}

// Short-lived one-time WebSocket auth tickets for clients without cookies
const wsTickets = new Map<string, { userId: number; displayName?: string; expiresAt: number }>();

export function issueWsTicket(userId: number, displayName?: string): string {
  const now = Date.now();
  for (const [k, v] of wsTickets.entries()) {
    if (v.expiresAt < now) wsTickets.delete(k);
  }
  const ticket = crypto.randomBytes(24).toString('hex');
  wsTickets.set(ticket, { userId, displayName, expiresAt: now + 30_000 });
  return ticket;
}

export function consumeWsTicketInfo(ticket: string): { userId: number; displayName?: string } | null {
  const entry = wsTickets.get(ticket);
  if (!entry) return null;
  wsTickets.delete(ticket);
  if (entry.expiresAt < Date.now()) return null;
  return { userId: entry.userId, displayName: entry.displayName };
}

export function consumeWsTicket(ticket: string): number | null {
  const info = consumeWsTicketInfo(ticket);
  return info ? info.userId : null;
}
