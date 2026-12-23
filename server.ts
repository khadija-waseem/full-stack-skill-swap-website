import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import {
  attachOptionalAuth,
  clearSessionCookie,
  extractToken,
  issueSession,
  issueWsTicket,
  lookupUserByToken,
  requireAdmin,
  requireAuth,
  revokeSession,
  setSessionCookie,
  type AuthenticatedRequest,
} from './server/auth';
import {
  DEFAULT_NOTIF_PREFS,
  DEFAULT_PRIVACY,
  buildPublicUser,
  createNotification,
  dayFromOffset,
  db,
  getPublicUser,
  hasPersonalContact,
  hashPassword,
  hashToken,
  mapGoalRow,
  mapMessageRow,
  mapNotifRow,
  mapPlatformReviewRow,
  mapReportRow,
  mapResourceRow,
  mapSessionRow,
  mapTicketRow,
  mapTxRow,
  sanitizeUrl,
  threadKey,
  verifyPassword,
  type UserRow,
} from './server/db';
import { attachRealtimeServer, broadcastAll, emitToUser, emitToUsers, getOnlineUserIds } from './server/realtime';
import { uidToAppIdServer, verifyFirebaseIdToken } from './server/firebaseVerify';
import type { Skill, SkillLevel, SessionStatus } from './src/types/skillswap';

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const isProd = process.env.NODE_ENV === 'production';

app.set('trust proxy', true);
app.use(express.json({ limit: '1mb' }));

// Security headers (no X-Frame-Options so preview iframe works smoothly)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_LEVELS = new Set<SkillLevel>(['Beginner', 'Intermediate', 'Advanced']);
const VALID_STATUSES = new Set<SessionStatus>(['pending', 'accepted', 'rejected', 'completed', 'cancelled']);
const VALID_AVAILABILITY = new Set(['online', 'unavailable', 'offline']);
const VALID_RESOURCE_TYPES = new Set(['document', 'link', 'note']);

// Simple in-memory rate limiter for auth & ticket endpoints
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = rateBuckets.get(key);
  if (!entry || entry.resetAt < now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= max) return false;
  entry.count += 1;
  return true;
}

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string') return fwd.split(',')[0].trim();
  return req.socket.remoteAddress || 'unknown';
}

function loadWorkspaceSnapshot(userId: number, onlineIds: Set<number>) {
  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as UserRow | undefined;
  if (!userRow || !userRow.active) return null;

  const currentUser = buildPublicUser(userRow, onlineIds);
  const allUserRows = db.prepare('SELECT * FROM users ORDER BY id ASC').all() as unknown as UserRow[];
  const publicUsers = allUserRows.map((row) => {
    const pub = buildPublicUser(row, onlineIds);
    // Keep other members' email private unless caller is admin or self
    if (pub.id !== currentUser.id && currentUser.role !== 'admin') {
      return {
        ...pub,
        email: '',
        notificationPrefs: DEFAULT_NOTIF_PREFS,
        blockedUserIds: [],
      };
    }
    return pub;
  });

  const sessionRows = db
    .prepare(
      `SELECT * FROM sessions
       WHERE teacher_id = ? OR learner_id = ?
       ORDER BY date ASC, time ASC`
    )
    .all(userId, userId) as Array<Record<string, unknown>>;

  const msgRows = db
    .prepare(
      `SELECT * FROM messages
       WHERE sender_id = ? OR recipient_id = ?
       ORDER BY created_at_ms ASC`
    )
    .all(userId, userId) as Array<Record<string, unknown>>;

  const messages: Record<string, ReturnType<typeof mapMessageRow>[]> = {};
  for (const row of msgRows) {
    const key = String(row.thread_key);
    if (!messages[key]) messages[key] = [];
    messages[key].push(mapMessageRow(row));
  }

  const txRows = db
    .prepare('SELECT * FROM transactions WHERE user_id = ? ORDER BY id DESC LIMIT 200')
    .all(userId) as Array<Record<string, unknown>>;

  const goalRows = db
    .prepare('SELECT * FROM goals WHERE user_id = ? ORDER BY id DESC')
    .all(userId) as Array<Record<string, unknown>>;

  const resourceRows = db
    .prepare(
      `SELECT * FROM resources
       WHERE owner_id = ? OR shared_with_id = ? OR shared_with_id IS NULL
       ORDER BY id DESC`
    )
    .all(userId, userId) as Array<Record<string, unknown>>;

  const notifRows = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 100')
    .all(userId) as Array<Record<string, unknown>>;

  const ticketRows =
    currentUser.role === 'admin'
      ? (db.prepare('SELECT * FROM tickets ORDER BY id DESC').all() as Array<Record<string, unknown>>)
      : (db
          .prepare('SELECT * FROM tickets WHERE user_id = ? ORDER BY id DESC')
          .all(userId) as Array<Record<string, unknown>>);

  const reportRows =
    currentUser.role === 'admin'
      ? (db.prepare('SELECT * FROM reports ORDER BY id DESC').all() as Array<Record<string, unknown>>)
      : [];

  return {
    currentUser,
    users: publicUsers,
    onlineUserIds: Array.from(onlineIds),
    sessions: sessionRows.map(mapSessionRow),
    messages,
    transactions: txRows.map(mapTxRow),
    goals: goalRows.map(mapGoalRow),
    resources: resourceRows.map(mapResourceRow),
    notifications: notifRows.map(mapNotifRow),
    tickets: ticketRows.map(mapTicketRow),
    reports: reportRows.map(mapReportRow),
  };
}

// =============================================================================
// Health & Public Overview
// =============================================================================

app.get('/api/health', (_req, res) => {
  const userCount = (db.prepare('SELECT COUNT(*) AS cnt FROM users').get() as { cnt: number }).cnt;
  const sessionCount = (db.prepare('SELECT COUNT(*) AS cnt FROM sessions').get() as { cnt: number }).cnt;
  res.json({
    status: 'ok',
    database: 'sqlite (node:sqlite)',
    realtime: 'websocket (/ws)',
    users: userCount,
    sessions: sessionCount,
    onlineUsers: getOnlineUserIds().size,
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/rtc-config', (_req, res) => {
  const iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }> = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
    { urls: 'stun:global.stun.twilio.com:3478' },
  ];
  const turnUrl = process.env.TURN_URL?.trim();
  const turnUser = process.env.TURN_USERNAME?.trim();
  const turnCred = process.env.TURN_CREDENTIAL?.trim();
  if (turnUrl && turnUser && turnCred) {
    iceServers.push({
      urls: turnUrl.split(',').map((u) => u.trim()).filter(Boolean),
      username: turnUser,
      credential: turnCred,
    });
  }
  res.json({ iceServers });
});

app.get('/api/public/stats', (_req, res) => {
  const members = (db.prepare("SELECT COUNT(*) AS cnt FROM users WHERE active = 1").get() as { cnt: number }).cnt;
  const sessions = (db.prepare('SELECT COUNT(*) AS cnt FROM sessions').get() as { cnt: number }).cnt;
  const resources = (db.prepare('SELECT COUNT(*) AS cnt FROM resources').get() as { cnt: number }).cnt;
  const ratingAgg = db
    .prepare('SELECT COUNT(*) AS cnt, AVG(stars) AS avgStars FROM platform_reviews')
    .get() as { cnt: number; avgStars: number | null };
  const recentRows = db
    .prepare('SELECT * FROM platform_reviews ORDER BY id DESC LIMIT 6')
    .all() as Array<Record<string, unknown>>;
  res.json({
    members,
    sessions,
    resources,
    onlineNow: getOnlineUserIds().size,
    ratingCount: Number(ratingAgg?.cnt || 0),
    ratingAverage: ratingAgg?.cnt ? Number(Number(ratingAgg.avgStars || 0).toFixed(1)) : 0,
    recentRatings: recentRows.map(mapPlatformReviewRow),
  });
});

app.get('/api/platform-reviews', (_req, res) => {
  const ratingAgg = db
    .prepare('SELECT COUNT(*) AS cnt, AVG(stars) AS avgStars FROM platform_reviews')
    .get() as { cnt: number; avgStars: number | null };
  const rows = db
    .prepare('SELECT * FROM platform_reviews ORDER BY id DESC LIMIT 50')
    .all() as Array<Record<string, unknown>>;
  res.json({
    count: Number(ratingAgg?.cnt || 0),
    average: ratingAgg?.cnt ? Number(Number(ratingAgg.avgStars || 0).toFixed(1)) : 0,
    reviews: rows.map(mapPlatformReviewRow),
  });
});

app.post('/api/platform-reviews', attachOptionalAuth, (req: AuthenticatedRequest, res: Response) => {
  if (!checkRateLimit(`plrev:${getClientIp(req)}`, 15, 60_000)) {
    res.status(429).json({ error: 'Too many rating submissions. Please wait a minute.' });
    return;
  }
  const user = req.authUser;
  const stars = Math.round(Number(req.body?.stars));
  const authorName = user
    ? user.name
    : String(req.body?.authorName ?? '').trim().slice(0, 80);
  const comment = String(req.body?.comment ?? '').trim().slice(0, 600);

  if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
    res.status(400).json({ error: 'Please select a star rating between 1 and 5.' });
    return;
  }
  if (authorName.length < 2) {
    res.status(400).json({ error: 'Please enter your name (at least 2 characters).' });
    return;
  }
  if (comment.length < 5) {
    res.status(400).json({ error: 'Please write a short comment (at least 5 characters).' });
    return;
  }

  const createdAt = dayFromOffset(0);
  let savedId = 0;

  // Logged-in users update their own experience review rather than duplicating spam
  if (user) {
    const existing = db
      .prepare('SELECT id FROM platform_reviews WHERE user_id = ? ORDER BY id DESC LIMIT 1')
      .get(user.id) as { id: number } | undefined;
    if (existing) {
      db.prepare('UPDATE platform_reviews SET author_name = ?, stars = ?, comment = ?, created_at = ? WHERE id = ?').run(
        authorName,
        stars,
        comment,
        createdAt,
        existing.id
      );
      savedId = existing.id;
    }
  }

  if (!savedId) {
    const result = db
      .prepare(
        'INSERT INTO platform_reviews (user_id, author_name, stars, comment, created_at) VALUES (?, ?, ?, ?, ?)'
      )
      .run(user ? user.id : null, authorName, stars, comment, createdAt);
    savedId = Number(result.lastInsertRowid);
  }

  const row = db
    .prepare('SELECT * FROM platform_reviews WHERE id = ?')
    .get(savedId) as Record<string, unknown>;
  const review = mapPlatformReviewRow(row);
  const ratingAgg = db
    .prepare('SELECT COUNT(*) AS cnt, AVG(stars) AS avgStars FROM platform_reviews')
    .get() as { cnt: number; avgStars: number | null };
  const payload = {
    review,
    count: Number(ratingAgg?.cnt || 0),
    average: ratingAgg?.cnt ? Number(Number(ratingAgg.avgStars || 0).toFixed(1)) : 0,
  };
  broadcastAll('platform:review', payload);
  res.status(201).json(payload);
});

// Project source ZIP download has been disabled by the site owner.

// =============================================================================
// Authentication
// =============================================================================

app.post('/api/auth/register', (req: Request, res: Response) => {
  if (!checkRateLimit(`reg:${getClientIp(req)}`, 20, 60_000)) {
    res.status(429).json({ error: 'Too many signup attempts. Please wait a minute.' });
    return;
  }

  const name = String(req.body?.name ?? '').trim();
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');

  if (name.length < 2 || name.length > 80) {
    res.status(400).json({ error: 'Full name must be between 2 and 80 characters.' });
    return;
  }
  if (!EMAIL_REGEX.test(email) || email.length > 160) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
    return;
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const today = dayFromOffset(0);
  const passwordHash = hashPassword(password);
  const code = String(crypto.randomInt(100000, 999999));
  const configuredAdminEmail = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();

  let userId = 0;
  db.exec('BEGIN IMMEDIATE;');
  try {
    const adminCount = (db.prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'").get() as { cnt: number }).cnt;
    const role: 'admin' | 'user' =
      (configuredAdminEmail && email === configuredAdminEmail) || (!configuredAdminEmail && adminCount === 0)
        ? 'admin'
        : 'user';

    const result = db
      .prepare(
        `INSERT INTO users (
          name, email, password_hash, bio, role, active, email_verified, verification_code,
          credits, teach_json, learn_json, days_json, time_slots_json, availability_status,
          privacy_json, notification_prefs_json, blocked_user_ids_json, joined_at
        ) VALUES (?, ?, ?, '', ?, 1, 0, ?, 3, '[]', '[]', ?, ?, 'online', ?, ?, '[]', ?)`
      )
      .run(
        name,
        email,
        passwordHash,
        role,
        code,
        JSON.stringify(['Mon', 'Wed', 'Fri']),
        JSON.stringify(['Evening (18:00-21:00)']),
        JSON.stringify(DEFAULT_PRIVACY),
        JSON.stringify(DEFAULT_NOTIF_PREFS),
        today
      );

    userId = Number(result.lastInsertRowid);
    db.prepare(
      `INSERT INTO transactions (user_id, type, amount, balance_after, skill, partner_name, description, created_at)
       VALUES (?, 'welcome_bonus', 3, 3, 'Welcome Bonus', 'SkillSwap', 'Starting virtual credits for new members', ?)`
    ).run(userId, today);
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  const token = issueSession(userId);
  setSessionCookie(req, res, token);

  const snapshot = loadWorkspaceSnapshot(userId, getOnlineUserIds());
  if (snapshot) {
    broadcastAll('user:joined', { userId });
  }
  res.status(201).json({ token, snapshot });
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  if (!checkRateLimit(`login:${getClientIp(req)}`, 30, 60_000)) {
    res.status(429).json({ error: 'Too many sign-in attempts. Please wait a minute.' });
    return;
  }

  const email = String(req.body?.email ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');
  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as UserRow | undefined;
  if (!row) {
    const totalUsers = (db.prepare('SELECT COUNT(*) AS cnt FROM users').get() as { cnt: number }).cnt;
    if (totalUsers === 0) {
      res.status(401).json({
        error:
          'No accounts are saved on this server yet (the local database may have restarted or reset). Please create your account again.',
      });
      return;
    }
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }
  if (!verifyPassword(password, row.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }
  if (!row.active) {
    res.status(403).json({ error: 'This account has been deactivated by an administrator.' });
    return;
  }

  const token = issueSession(row.id);
  setSessionCookie(req, res, token);

  const snapshot = loadWorkspaceSnapshot(row.id, getOnlineUserIds());
  res.json({ token, snapshot });
});

app.post('/api/auth/logout', attachOptionalAuth, (req: AuthenticatedRequest, res: Response) => {
  revokeSession(req.authTokenHash);
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.get('/api/auth/me', attachOptionalAuth, (req: AuthenticatedRequest, res: Response) => {
  if (!req.authUser) {
    res.json({ authenticated: false, snapshot: null });
    return;
  }
  const snapshot = loadWorkspaceSnapshot(req.authUser.id, getOnlineUserIds());
  res.json({ authenticated: Boolean(snapshot), snapshot });
});

async function sendResetEmailIfConfigured(toEmail: string, name: string, code: string): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.MAIL_FROM?.trim();
  if (!apiKey || !from) return false;
  try {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [toEmail],
        subject: 'Your SkillSwap Password Reset Code',
        text: `Hi ${name},\n\nYour SkillSwap password reset code is: ${code}\n\nThis code expires in 15 minutes. If you did not request a password reset, you can safely ignore this email.`,
      }),
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      console.error(`[mail] Resend email request failed (HTTP ${resp.status}): ${errText.slice(0, 200)}`);
    }
    return resp.ok;
  } catch (err) {
    console.error('[mail] Resend email request error:', err instanceof Error ? err.message : err);
    return false;
  }
}

app.post('/api/auth/forgot-password', async (req: Request, res: Response) => {
  const ip = getClientIp(req);
  if (!checkRateLimit(`fp-ip:${ip}`, 10, 15 * 60_000)) {
    res.status(429).json({ error: 'Too many password reset requests. Please wait a few minutes.' });
    return;
  }

  const email = String(req.body?.email ?? '').trim().toLowerCase();
  if (!EMAIL_REGEX.test(email) || email.length > 160) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (!checkRateLimit(`fp-email:${email}`, 5, 15 * 60_000)) {
    res.status(429).json({ error: 'Too many reset requests for this email. Please wait a few minutes.' });
    return;
  }

  const emailConfigured = Boolean(process.env.RESEND_API_KEY?.trim() && process.env.MAIL_FROM?.trim());
  const totalUsers = (db.prepare('SELECT COUNT(*) AS cnt FROM users').get() as { cnt: number }).cnt;
  if (totalUsers === 0) {
    res.status(404).json({
      error:
        'No accounts are saved on this server yet (the local database may have restarted or reset). Please create your account again instead of resetting a password.',
    });
    return;
  }

  const genericMessage = emailConfigured
    ? 'If an account exists for that email, we sent a 6-digit reset code. It expires in 15 minutes.'
    : 'If an account exists for that email, a reset request has been created. Please request your 6-digit reset code from the site administrator.';

  const userRow = db
    .prepare('SELECT id, name, email, active FROM users WHERE email = ?')
    .get(email) as { id: number; name: string; email: string; active: number } | undefined;

  if (!userRow || !userRow.active) {
    res.json({ ok: true, emailConfigured, message: genericMessage });
    return;
  }

  const code = String(crypto.randomInt(100000, 999999));
  const codeHash = hashToken(code);
  const now = Date.now();
  const expiresAt = now + 15 * 60_000;

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare('UPDATE password_resets SET used = 1 WHERE user_id = ? AND used = 0').run(userRow.id);
    db.prepare(
      'INSERT INTO password_resets (user_id, code_hash, expires_at, attempts, used, created_at) VALUES (?, ?, ?, 0, 0, ?)'
    ).run(userRow.id, codeHash, expiresAt, now);
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  const delivered = await sendResetEmailIfConfigured(userRow.email, userRow.name, code);
  if (!delivered) {
    const admins = db.prepare("SELECT id FROM users WHERE role = 'admin' AND active = 1").all() as Array<{ id: number }>;
    emitToUsers(
      admins.map((a) => a.id),
      'admin:reset_request',
      { userId: userRow.id, name: userRow.name, email: userRow.email, createdAt: now }
    );
  }

  res.json({ ok: true, emailConfigured: delivered || emailConfigured, message: genericMessage });
});

app.post('/api/auth/reset-password', (req: Request, res: Response) => {
  if (!checkRateLimit(`rp-ip:${getClientIp(req)}`, 15, 15 * 60_000)) {
    res.status(429).json({ error: 'Too many attempts. Please wait a few minutes and try again.' });
    return;
  }

  const email = String(req.body?.email ?? '').trim().toLowerCase();
  const code = String(req.body?.code ?? '').trim();
  const newPassword = String(req.body?.newPassword ?? '');

  if (!EMAIL_REGEX.test(email) || !/^\d{6}$/.test(code)) {
    res.status(400).json({ error: 'Please enter a valid email address and 6-digit reset code.' });
    return;
  }
  if (newPassword.length < 6 || newPassword.length > 128) {
    res.status(400).json({ error: 'New password must be between 6 and 128 characters.' });
    return;
  }
  if (!/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
    res.status(400).json({ error: 'New password must include at least one letter and one number.' });
    return;
  }

  const userRow = db
    .prepare('SELECT id, active FROM users WHERE email = ?')
    .get(email) as { id: number; active: number } | undefined;
  if (!userRow || !userRow.active) {
    res.status(400).json({ error: 'Invalid or expired reset code.' });
    return;
  }

  const resetRow = db
    .prepare(
      `SELECT id, code_hash, expires_at, attempts
       FROM password_resets
       WHERE user_id = ? AND used = 0
       ORDER BY id DESC
       LIMIT 1`
    )
    .get(userRow.id) as { id: number; code_hash: string; expires_at: number; attempts: number } | undefined;

  if (!resetRow || resetRow.expires_at < Date.now() || resetRow.attempts >= 5) {
    res.status(400).json({ error: 'Invalid or expired reset code. Please request a new one.' });
    return;
  }

  const expected = Buffer.from(resetRow.code_hash, 'hex');
  const actual = Buffer.from(hashToken(code), 'hex');
  const isMatch = expected.length === actual.length && crypto.timingSafeEqual(expected, actual);

  if (!isMatch) {
    const nextAttempts = resetRow.attempts + 1;
    db.prepare('UPDATE password_resets SET attempts = ?, used = ? WHERE id = ?').run(
      nextAttempts,
      nextAttempts >= 5 ? 1 : 0,
      resetRow.id
    );
    res.status(400).json({ error: 'Invalid or expired reset code.' });
    return;
  }

  const newHash = hashPassword(newPassword);
  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(newHash, userRow.id);
    db.prepare('UPDATE password_resets SET used = 1 WHERE user_id = ?').run(userRow.id);
    // Revoke all existing sessions so old devices must sign in with the new password
    db.prepare('DELETE FROM auth_sessions WHERE user_id = ?').run(userRow.id);
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  res.json({ ok: true, message: 'Password updated successfully. You can now sign in.' });
});

app.post('/api/ws-ticket', async (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const rawToken = authHeader.slice(7).trim();
    const verified = await verifyFirebaseIdToken(rawToken);
    if (verified) {
      const appId = uidToAppIdServer(verified.uid);
      const requestedName =
        typeof req.body?.name === 'string' && req.body.name.trim()
          ? req.body.name.trim().slice(0, 80)
          : verified.name || verified.email?.split('@')[0] || 'Member';
      const ticket = issueWsTicket(appId, requestedName);
      res.json({ ticket, appId });
      return;
    }
  }
  const { token } = extractToken(req);
  if (token) {
    const found = lookupUserByToken(token);
    if (found) {
      const ticket = issueWsTicket(found.user.id, found.user.name);
      res.json({ ticket, appId: found.user.id });
      return;
    }
  }
  res.status(401).json({ error: 'Authentication required. Please sign in.' });
});

app.get('/api/bootstrap', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const snapshot = loadWorkspaceSnapshot(req.authUser!.id, getOnlineUserIds());
  if (!snapshot) {
    res.status(401).json({ error: 'Account not found or inactive.' });
    return;
  }
  res.json(snapshot);
});

// =============================================================================
// Profile & Preferences
// =============================================================================

app.patch('/api/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.authUser!.id;
  const name = String(req.body?.name ?? '').trim();
  const bio = String(req.body?.bio ?? '').trim().slice(0, 600);
  const days = Array.isArray(req.body?.days)
    ? req.body.days.filter((d: unknown): d is string => typeof d === 'string').slice(0, 7)
    : req.authUser!.days;
  const timeSlots = Array.isArray(req.body?.timeSlots)
    ? req.body.timeSlots.filter((t: unknown): t is string => typeof t === 'string').slice(0, 6)
    : req.authUser!.timeSlots;

  if (name.length < 2 || name.length > 80) {
    res.status(400).json({ error: 'Full name must be between 2 and 80 characters.' });
    return;
  }

  db.prepare('UPDATE users SET name = ?, bio = ?, days_json = ?, time_slots_json = ? WHERE id = ?').run(
    name,
    bio,
    JSON.stringify(days),
    JSON.stringify(timeSlots),
    userId
  );

  // Keep denormalized display names consistent in resources
  db.prepare('UPDATE resources SET owner_name = ? WHERE owner_id = ?').run(name, userId);
  db.prepare('UPDATE resources SET shared_with_name = ? WHERE shared_with_id = ?').run(name, userId);

  const updated = getPublicUser(userId, getOnlineUserIds());
  broadcastAll('user:updated', { userId });
  res.json({ user: updated });
});

app.patch('/api/profile/status', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const status = String(req.body?.status ?? '');
  if (!VALID_AVAILABILITY.has(status)) {
    res.status(400).json({ error: 'Invalid availability status.' });
    return;
  }
  db.prepare('UPDATE users SET availability_status = ? WHERE id = ?').run(status, req.authUser!.id);
  broadcastAll('user:updated', { userId: req.authUser!.id });
  res.json({ status });
});

app.post('/api/profile/verification-code', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const code = String(crypto.randomInt(100000, 999999));
  db.prepare('UPDATE users SET verification_code = ? WHERE id = ?').run(code, req.authUser!.id);
  // Note: when SMTP is configured in production, send this code via email instead of returning it.
  res.json({ code });
});

app.post('/api/profile/verify-email', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const submitted = String(req.body?.code ?? '').trim();
  const row = db.prepare('SELECT verification_code FROM users WHERE id = ?').get(req.authUser!.id) as
    | { verification_code: string | null }
    | undefined;
  if (!row?.verification_code || submitted !== row.verification_code) {
    res.status(400).json({ error: 'Incorrect verification code.' });
    return;
  }
  db.prepare('UPDATE users SET email_verified = 1, verification_code = NULL WHERE id = ?').run(req.authUser!.id);
  broadcastAll('user:updated', { userId: req.authUser!.id });
  res.json({ emailVerified: true });
});

app.patch('/api/profile/password', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const currentPassword = String(req.body?.currentPassword ?? '');
  const newPassword = String(req.body?.newPassword ?? '');
  const row = req.authUserRow!;
  if (!verifyPassword(currentPassword, row.password_hash)) {
    res.status(400).json({ error: 'Current password is incorrect.' });
    return;
  }
  if (newPassword.length < 6 || newPassword.length > 128) {
    res.status(400).json({ error: 'New password must be between 6 and 128 characters.' });
    return;
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), row.id);
  res.json({ ok: true });
});

app.patch('/api/profile/privacy', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const privacy = {
    showBio: Boolean(req.body?.showBio),
    showAvailability: Boolean(req.body?.showAvailability),
    showReviews: Boolean(req.body?.showReviews),
    showOnlineStatus: Boolean(req.body?.showOnlineStatus),
  };
  db.prepare('UPDATE users SET privacy_json = ? WHERE id = ?').run(JSON.stringify(privacy), req.authUser!.id);
  broadcastAll('user:updated', { userId: req.authUser!.id });
  res.json({ privacy });
});

app.patch('/api/profile/notifications', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const prefs = {
    sessionRequests: Boolean(req.body?.sessionRequests),
    sessionUpdates: Boolean(req.body?.sessionUpdates),
    messages: Boolean(req.body?.messages),
    approachingReminders: Boolean(req.body?.approachingReminders),
    credits: Boolean(req.body?.credits),
    reviews: Boolean(req.body?.reviews),
  };
  db.prepare('UPDATE users SET notification_prefs_json = ? WHERE id = ?').run(
    JSON.stringify(prefs),
    req.authUser!.id
  );
  res.json({ notificationPrefs: prefs });
});

// =============================================================================
// Skills
// =============================================================================

app.post('/api/skills', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const type = req.body?.type === 'teach' ? 'teach' : req.body?.type === 'learn' ? 'learn' : null;
  const name = String(req.body?.name ?? '').trim().slice(0, 60);
  const level = String(req.body?.level ?? 'Beginner') as SkillLevel;
  const category = String(req.body?.category ?? 'Other').trim().slice(0, 40);

  if (!type) {
    res.status(400).json({ error: 'Skill type must be teach or learn.' });
    return;
  }
  if (!name) {
    res.status(400).json({ error: 'Please enter a skill name.' });
    return;
  }
  if (!VALID_LEVELS.has(level)) {
    res.status(400).json({ error: 'Invalid skill level.' });
    return;
  }

  const currentSkills: Skill[] = [...req.authUser![type]];
  if (currentSkills.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
    res.status(409).json({ error: 'This skill is already in your list.' });
    return;
  }

  currentSkills.push({ name, level, category });
  const col = type === 'teach' ? 'teach_json' : 'learn_json';
  db.prepare(`UPDATE users SET ${col} = ? WHERE id = ?`).run(JSON.stringify(currentSkills), req.authUser!.id);
  broadcastAll('user:updated', { userId: req.authUser!.id });
  res.status(201).json({ type, skills: currentSkills });
});

app.delete('/api/skills/:type/:name', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const type = req.params.type === 'teach' ? 'teach' : req.params.type === 'learn' ? 'learn' : null;
  const name = decodeURIComponent(req.params.name || '');
  if (!type || !name) {
    res.status(400).json({ error: 'Invalid skill removal request.' });
    return;
  }
  const nextSkills = req.authUser![type].filter((s) => s.name !== name);
  const col = type === 'teach' ? 'teach_json' : 'learn_json';
  db.prepare(`UPDATE users SET ${col} = ? WHERE id = ?`).run(JSON.stringify(nextSkills), req.authUser!.id);
  broadcastAll('user:updated', { userId: req.authUser!.id });
  res.json({ type, skills: nextSkills });
});

// =============================================================================
// Sessions & Credits
// =============================================================================

app.post('/api/sessions', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const partnerId = Number(req.body?.partnerId);
  const skill = String(req.body?.skill ?? '').trim().slice(0, 80);
  const date = String(req.body?.date ?? '').trim();
  const time = String(req.body?.time ?? '').trim();
  const notes = String(req.body?.notes ?? '').trim().slice(0, 500);
  const exchangeMode = req.body?.exchangeMode === 'credit' ? 'credit' : 'mutual';

  if (user.credits < 1) {
    res.status(400).json({ error: 'You need at least 1 credit to request a session.' });
    return;
  }
  if (!Number.isInteger(partnerId) || partnerId <= 0 || partnerId === user.id) {
    res.status(400).json({ error: 'Invalid partner selected.' });
    return;
  }
  const partnerRow = db.prepare('SELECT id, active, blocked_user_ids_json FROM users WHERE id = ?').get(partnerId) as
    | { id: number; active: number; blocked_user_ids_json: string }
    | undefined;
  if (!partnerRow || !partnerRow.active) {
    res.status(404).json({ error: 'Selected partner is unavailable.' });
    return;
  }
  if (!skill || !date || !time) {
    res.status(400).json({ error: 'Skill, date, and time are required.' });
    return;
  }

  const createdAt = dayFromOffset(0);
  const result = db
    .prepare(
      `INSERT INTO sessions (
        teacher_id, learner_id, skill, date, time, duration_mins, notes, exchange_mode, status, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, 60, ?, ?, 'pending', ?, ?)`
    )
    .run(partnerId, user.id, skill, date, time, notes, exchangeMode, user.id, createdAt);

  const sessionRow = db
    .prepare('SELECT * FROM sessions WHERE id = ?')
    .get(Number(result.lastInsertRowid)) as Record<string, unknown>;
  const session = mapSessionRow(sessionRow);

  const notif = createNotification(
    partnerId,
    'session_request',
    'New session request',
    `${user.name} requested a ${skill} session on ${date} at ${time}.`,
    '/sessions'
  );

  emitToUsers([user.id, partnerId], 'session:updated', { session });
  if (notif) emitToUser(partnerId, 'notification:created', { notification: notif });
  res.status(201).json({ session });
});

app.patch('/api/sessions/:id/status', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const sessionId = Number(req.params.id);
  const status = String(req.body?.status ?? '') as SessionStatus;

  if (!Number.isInteger(sessionId) || !VALID_STATUSES.has(status)) {
    res.status(400).json({ error: 'Invalid session status update.' });
    return;
  }

  const row = db.prepare('SELECT * FROM sessions WHERE id = ?').get(sessionId) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Session not found.' });
    return;
  }
  const teacherId = Number(row.teacher_id);
  const learnerId = Number(row.learner_id);
  if (teacherId !== user.id && learnerId !== user.id) {
    res.status(403).json({ error: 'You are not a participant in this session.' });
    return;
  }

  const currentStatus = String(row.status);
  if (currentStatus === 'completed' && status === 'completed') {
    res.json({ session: mapSessionRow(row) });
    return;
  }

  const skill = String(row.skill);
  const date = String(row.date);
  const createdAt = dayFromOffset(0);
  const emittedNotifs: Array<{ userId: number; notif: ReturnType<typeof createNotification> }> = [];
  const emittedTx: Array<{ userId: number; tx: ReturnType<typeof mapTxRow> }> = [];

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare('UPDATE sessions SET status = ? WHERE id = ?').run(status, sessionId);

    if (status === 'completed' && currentStatus !== 'completed') {
      const teacher = db.prepare('SELECT id, name, credits FROM users WHERE id = ?').get(teacherId) as
        | { id: number; name: string; credits: number }
        | undefined;
      const learner = db.prepare('SELECT id, name, credits FROM users WHERE id = ?').get(learnerId) as
        | { id: number; name: string; credits: number }
        | undefined;

      if (teacher && learner) {
        const teacherBal = teacher.credits + 1;
        const learnerBal = Math.max(0, learner.credits - 1);
        db.prepare('UPDATE users SET credits = ? WHERE id = ?').run(teacherBal, teacher.id);
        db.prepare('UPDATE users SET credits = ? WHERE id = ?').run(learnerBal, learner.id);

        const tx1Res = db
          .prepare(
            `INSERT INTO transactions (user_id, type, amount, balance_after, skill, partner_name, session_id, description, created_at)
             VALUES (?, 'earned', 1, ?, ?, ?, ?, ?, ?)`
          )
          .run(teacher.id, teacherBal, skill, learner.name, sessionId, `Earned 1 credit for teaching ${skill}`, createdAt);

        const tx2Res = db
          .prepare(
            `INSERT INTO transactions (user_id, type, amount, balance_after, skill, partner_name, session_id, description, created_at)
             VALUES (?, 'spent', -1, ?, ?, ?, ?, ?, ?)`
          )
          .run(learner.id, learnerBal, skill, teacher.name, sessionId, `Spent 1 credit for learning ${skill}`, createdAt);

        const tx1 = db.prepare('SELECT * FROM transactions WHERE id = ?').get(Number(tx1Res.lastInsertRowid)) as Record<string, unknown>;
        const tx2 = db.prepare('SELECT * FROM transactions WHERE id = ?').get(Number(tx2Res.lastInsertRowid)) as Record<string, unknown>;
        emittedTx.push({ userId: teacher.id, tx: mapTxRow(tx1) });
        emittedTx.push({ userId: learner.id, tx: mapTxRow(tx2) });

        emittedNotifs.push({
          userId: teacher.id,
          notif: createNotification(
            teacher.id,
            'credit',
            'Credit earned (+1)',
            `Earned 1 credit after completing ${skill} with ${learner.name}.`,
            '/credits'
          ),
        });
        emittedNotifs.push({
          userId: learner.id,
          notif: createNotification(
            learner.id,
            'credit',
            'Credit spent (-1)',
            `1 credit applied for completed ${skill} lesson with ${teacher.name}.`,
            '/credits'
          ),
        });
      }
    } else {
      const partnerId = teacherId === user.id ? learnerId : teacherId;
      emittedNotifs.push({
        userId: partnerId,
        notif: createNotification(
          partnerId,
          'session_update',
          `Session ${status}`,
          `${user.name} ${status} the ${skill} session on ${date}.`,
          '/sessions'
        ),
      });
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  const updatedRow = db.prepare('SELECT * FROM sessions WHERE id = ?').get(sessionId) as Record<string, unknown>;
  const session = mapSessionRow(updatedRow);
  emitToUsers([teacherId, learnerId], 'session:updated', { session });
  for (const item of emittedTx) {
    emitToUser(item.userId, 'credit:updated', {
      transaction: item.tx,
      credits: item.tx.balanceAfter,
    });
  }
  for (const item of emittedNotifs) {
    if (item.notif) emitToUser(item.userId, 'notification:created', { notification: item.notif });
  }
  res.json({ session });
});

app.patch('/api/sessions/:id/reschedule', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const sessionId = Number(req.params.id);
  const date = String(req.body?.date ?? '').trim();
  const time = String(req.body?.time ?? '').trim();
  const note = String(req.body?.note ?? '').trim().slice(0, 500);

  if (!Number.isInteger(sessionId) || !date || !time) {
    res.status(400).json({ error: 'Valid session ID, date, and time are required.' });
    return;
  }
  const row = db.prepare('SELECT * FROM sessions WHERE id = ?').get(sessionId) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Session not found.' });
    return;
  }
  const teacherId = Number(row.teacher_id);
  const learnerId = Number(row.learner_id);
  if (teacherId !== user.id && learnerId !== user.id) {
    res.status(403).json({ error: 'You are not a participant in this session.' });
    return;
  }

  const rescheduledFrom = `${String(row.date)} ${String(row.time)}`;
  const nextNotes = note || String(row.notes || '');
  db.prepare('UPDATE sessions SET date = ?, time = ?, notes = ?, rescheduled_from = ? WHERE id = ?').run(
    date,
    time,
    nextNotes,
    rescheduledFrom,
    sessionId
  );

  const partnerId = teacherId === user.id ? learnerId : teacherId;
  const notif = createNotification(
    partnerId,
    'session_update',
    'Session rescheduled',
    `${user.name} moved ${String(row.skill)} to ${date} at ${time}.`,
    '/sessions'
  );

  const updated = mapSessionRow(db.prepare('SELECT * FROM sessions WHERE id = ?').get(sessionId) as Record<string, unknown>);
  emitToUsers([teacherId, learnerId], 'session:updated', { session: updated });
  if (notif) emitToUser(partnerId, 'notification:created', { notification: notif });
  res.json({ session: updated });
});

app.post('/api/sessions/:id/cancel', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const sessionId = Number(req.params.id);
  const reason = String(req.body?.reason ?? '').trim().slice(0, 300) || 'Schedule conflict';

  const row = db.prepare('SELECT * FROM sessions WHERE id = ?').get(sessionId) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Session not found.' });
    return;
  }
  const teacherId = Number(row.teacher_id);
  const learnerId = Number(row.learner_id);
  if (teacherId !== user.id && learnerId !== user.id) {
    res.status(403).json({ error: 'You are not a participant in this session.' });
    return;
  }

  db.prepare("UPDATE sessions SET status = 'cancelled', cancel_reason = ? WHERE id = ?").run(reason, sessionId);
  const partnerId = teacherId === user.id ? learnerId : teacherId;
  const notif = createNotification(
    partnerId,
    'session_update',
    'Session cancelled',
    `${user.name} cancelled ${String(row.skill)} on ${String(row.date)}.`,
    '/sessions'
  );

  const updated = mapSessionRow(db.prepare('SELECT * FROM sessions WHERE id = ?').get(sessionId) as Record<string, unknown>);
  emitToUsers([teacherId, learnerId], 'session:updated', { session: updated });
  if (notif) emitToUser(partnerId, 'notification:created', { notification: notif });
  res.json({ session: updated });
});

// =============================================================================
// Reviews
// =============================================================================

app.post('/api/reviews', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const rawSessionId = req.body?.sessionId;
  const sessionId =
    rawSessionId !== null && rawSessionId !== undefined && rawSessionId !== ''
      ? Number(rawSessionId)
      : null;
  const rawTargetUserId = req.body?.targetUserId;
  const targetUserId =
    rawTargetUserId !== null && rawTargetUserId !== undefined && rawTargetUserId !== ''
      ? Number(rawTargetUserId)
      : null;
  const stars = Math.round(Number(req.body?.stars));
  const text = String(req.body?.text ?? '').trim().slice(0, 600);

  if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
    res.status(400).json({ error: 'Please select a valid rating between 1 and 5 stars.' });
    return;
  }

  let toUserId = 0;
  let skillLabel = 'your overall experience';
  const createdAt = dayFromOffset(0);
  let reviewId = 0;

  if (sessionId !== null) {
    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      res.status(400).json({ error: 'Invalid session ID.' });
      return;
    }
    const s = db.prepare('SELECT * FROM sessions WHERE id = ?').get(sessionId) as Record<string, unknown> | undefined;
    if (!s) {
      res.status(404).json({ error: 'Session not found.' });
      return;
    }
    const teacherId = Number(s.teacher_id);
    const learnerId = Number(s.learner_id);
    if (teacherId !== user.id && learnerId !== user.id) {
      res.status(403).json({ error: 'You are not a participant in this session.' });
      return;
    }
    const existing = db
      .prepare('SELECT id FROM reviews WHERE session_id = ? AND from_user_id = ?')
      .get(sessionId, user.id);
    if (existing) {
      res.status(409).json({ error: 'You have already reviewed this session.' });
      return;
    }
    toUserId = teacherId === user.id ? learnerId : teacherId;
    skillLabel = String(s.skill);

    const result = db
      .prepare(
        'INSERT INTO reviews (to_user_id, from_user_id, session_id, stars, text, created_at) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(toUserId, user.id, sessionId, stars, text, createdAt);
    reviewId = Number(result.lastInsertRowid);
  } else {
    // Direct member experience rating (updates caller's existing direct rating to prevent duplicates)
    if (!targetUserId || !Number.isInteger(targetUserId) || targetUserId <= 0) {
      res.status(400).json({ error: 'A valid member or session is required to submit a rating.' });
      return;
    }
    if (targetUserId === user.id) {
      res.status(400).json({ error: 'You cannot rate your own account.' });
      return;
    }
    const targetRow = db.prepare('SELECT id, active FROM users WHERE id = ?').get(targetUserId) as
      | { id: number; active: number }
      | undefined;
    if (!targetRow || !targetRow.active) {
      res.status(404).json({ error: 'Member not found.' });
      return;
    }
    toUserId = targetUserId;

    const existingDirect = db
      .prepare('SELECT id FROM reviews WHERE to_user_id = ? AND from_user_id = ? AND session_id IS NULL')
      .get(toUserId, user.id) as { id: number } | undefined;

    if (existingDirect) {
      db.prepare('UPDATE reviews SET stars = ?, text = ?, created_at = ? WHERE id = ?').run(
        stars,
        text,
        createdAt,
        existingDirect.id
      );
      reviewId = existingDirect.id;
    } else {
      const result = db
        .prepare(
          'INSERT INTO reviews (to_user_id, from_user_id, session_id, stars, text, created_at) VALUES (?, ?, NULL, ?, ?, ?)'
        )
        .run(toUserId, user.id, stars, text, createdAt);
      reviewId = Number(result.lastInsertRowid);
    }
  }

  const review = {
    id: reviewId,
    to: toUserId,
    from: user.id,
    fromName: user.name,
    session: sessionId,
    stars,
    text,
    createdAt,
  };

  const notif = createNotification(
    toUserId,
    'review',
    'New rating received',
    `${user.name} rated ${skillLabel} ${stars}/5.`,
    '/profile'
  );

  broadcastAll('user:updated', { userId: toUserId });
  emitToUsers([user.id, toUserId], 'review:created', { review });
  if (notif) emitToUser(toUserId, 'notification:created', { notification: notif });
  res.status(201).json({ review });
});

// =============================================================================
// Real-Time Messaging
// =============================================================================

app.get('/api/messages/:partnerId', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.authUser!.id;
  const partnerId = Number(req.params.partnerId);
  if (!Number.isInteger(partnerId) || partnerId <= 0) {
    res.status(400).json({ error: 'Invalid partner ID.' });
    return;
  }
  const key = threadKey(userId, partnerId);
  const rows = db
    .prepare('SELECT * FROM messages WHERE thread_key = ? ORDER BY created_at_ms ASC')
    .all(key) as Array<Record<string, unknown>>;
  res.json({ threadKey: key, messages: rows.map(mapMessageRow) });
});

app.post('/api/messages', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const partnerId = Number(req.body?.partnerId);
  const text = String(req.body?.text ?? '').trim().slice(0, 2000);
  const resourceId = req.body?.resourceId ? Number(req.body.resourceId) : null;

  if (!Number.isInteger(partnerId) || partnerId <= 0 || partnerId === user.id) {
    res.status(400).json({ error: 'Invalid message recipient.' });
    return;
  }
  if (!text) {
    res.status(400).json({ error: 'Message text cannot be empty.' });
    return;
  }
  if (hasPersonalContact(text)) {
    res.status(400).json({
      error: 'For safety, sharing phone numbers, personal emails, or external messaging handles is not allowed.',
    });
    return;
  }

  const partnerRow = db.prepare('SELECT id, active, blocked_user_ids_json FROM users WHERE id = ?').get(partnerId) as
    | { id: number; active: number; blocked_user_ids_json: string }
    | undefined;
  if (!partnerRow || !partnerRow.active) {
    res.status(404).json({ error: 'Recipient not found.' });
    return;
  }
  try {
    const partnerBlocked = JSON.parse(partnerRow.blocked_user_ids_json) as number[];
    if (partnerBlocked.includes(user.id) || user.blockedUserIds.includes(partnerId)) {
      res.status(403).json({ error: 'Messaging is blocked between these accounts.' });
      return;
    }
  } catch {
    // Ignore parse errors
  }

  const key = threadKey(user.id, partnerId);
  const now = Date.now();
  const result = db
    .prepare(
      `INSERT INTO messages (thread_key, sender_id, recipient_id, text, resource_id, created_at_ms)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(key, user.id, partnerId, text, resourceId, now);

  const message = mapMessageRow(
    db.prepare('SELECT * FROM messages WHERE id = ?').get(Number(result.lastInsertRowid)) as Record<string, unknown>
  );

  const notif = createNotification(
    partnerId,
    'message',
    `Message from ${user.name}`,
    text.slice(0, 70),
    `/messages?with=${user.id}`
  );

  emitToUsers([user.id, partnerId], 'message:created', { threadKey: key, message });
  if (notif) emitToUser(partnerId, 'notification:created', { notification: notif });
  res.status(201).json({ threadKey: key, message });
});

// =============================================================================
// Goals
// =============================================================================

app.post('/api/goals', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.authUser!.id;
  const skill = String(req.body?.skill ?? '').trim().slice(0, 80);
  const targetLevel = String(req.body?.targetLevel ?? 'Intermediate') as SkillLevel;
  const targetSessions = Math.max(1, Math.min(100, Math.round(Number(req.body?.targetSessions) || 1)));
  const deadline = String(req.body?.deadline ?? '').trim();
  const notes = String(req.body?.notes ?? '').trim().slice(0, 500);

  if (!skill || !VALID_LEVELS.has(targetLevel)) {
    res.status(400).json({ error: 'Valid skill and target level are required.' });
    return;
  }

  const result = db
    .prepare(
      `INSERT INTO goals (user_id, skill, target_level, target_sessions, completed_sessions, deadline, notes, created_at)
       VALUES (?, ?, ?, ?, 0, ?, ?, ?)`
    )
    .run(userId, skill, targetLevel, targetSessions, deadline, notes, dayFromOffset(0));

  const goal = mapGoalRow(
    db.prepare('SELECT * FROM goals WHERE id = ?').get(Number(result.lastInsertRowid)) as Record<string, unknown>
  );
  res.status(201).json({ goal });
});

app.patch('/api/goals/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const goalId = Number(req.params.id);
  const row = db.prepare('SELECT * FROM goals WHERE id = ? AND user_id = ?').get(goalId, req.authUser!.id) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Goal not found.' });
    return;
  }
  const target = Number(row.target_sessions);
  const nextVal = Math.max(0, Math.min(target, Math.round(Number(req.body?.completedSessions) || 0)));
  db.prepare('UPDATE goals SET completed_sessions = ? WHERE id = ?').run(nextVal, goalId);
  const goal = mapGoalRow(db.prepare('SELECT * FROM goals WHERE id = ?').get(goalId) as Record<string, unknown>);
  res.json({ goal });
});

app.delete('/api/goals/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const goalId = Number(req.params.id);
  const result = db.prepare('DELETE FROM goals WHERE id = ? AND user_id = ?').run(goalId, req.authUser!.id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Goal not found.' });
    return;
  }
  res.json({ ok: true });
});

// =============================================================================
// Resources
// =============================================================================

app.post('/api/resources', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const title = String(req.body?.title ?? '').trim().slice(0, 120);
  const type = String(req.body?.type ?? 'note');
  const skill = String(req.body?.skill ?? '').trim().slice(0, 80);
  const sharedWithId = req.body?.sharedWithId ? Number(req.body.sharedWithId) : null;
  const content = String(req.body?.content ?? '').trim().slice(0, 4000);
  const rawUrl = req.body?.url ? String(req.body.url) : '';
  const url = rawUrl.trim() ? sanitizeUrl(rawUrl) : null;

  if (!title || !VALID_RESOURCE_TYPES.has(type)) {
    res.status(400).json({ error: 'Valid resource title and type are required.' });
    return;
  }
  if (rawUrl.trim() && !url) {
    res.status(400).json({ error: 'Resource URL must start with http:// or https://.' });
    return;
  }

  let sharedPartnerId: number | null = null;
  let sharedPartnerName = 'All Matched Partners';
  if (sharedWithId) {
    const partnerRow = db.prepare('SELECT id, name FROM users WHERE id = ?').get(sharedWithId) as
      | { id: number; name: string }
      | undefined;
    if (partnerRow) {
      sharedPartnerId = partnerRow.id;
      sharedPartnerName = partnerRow.name;
    }
  }

  const result = db
    .prepare(
      `INSERT INTO resources (owner_id, owner_name, shared_with_id, shared_with_name, title, type, skill, url, content, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(user.id, user.name, sharedPartnerId, sharedPartnerName, title, type, skill, url, content, dayFromOffset(0));

  const resource = mapResourceRow(
    db.prepare('SELECT * FROM resources WHERE id = ?').get(Number(result.lastInsertRowid)) as Record<string, unknown>
  );

  if (sharedPartnerId) {
    emitToUsers([user.id, sharedPartnerId], 'resource:created', { resource });
  } else {
    broadcastAll('resource:created', { resource });
  }
  res.status(201).json({ resource });
});

app.delete('/api/resources/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const resourceId = Number(req.params.id);
  const user = req.authUser!;
  const row = db.prepare('SELECT owner_id, shared_with_id FROM resources WHERE id = ?').get(resourceId) as
    | { owner_id: number; shared_with_id: number | null }
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Resource not found.' });
    return;
  }
  if (row.owner_id !== user.id && user.role !== 'admin') {
    res.status(403).json({ error: 'Only the resource owner can delete it.' });
    return;
  }
  db.prepare('DELETE FROM resources WHERE id = ?').run(resourceId);
  if (row.shared_with_id) {
    emitToUsers([row.owner_id, row.shared_with_id], 'resource:deleted', { id: resourceId });
  } else {
    broadcastAll('resource:deleted', { id: resourceId });
  }
  res.json({ ok: true });
});

// =============================================================================
// Notifications, Reports & Blocks
// =============================================================================

app.patch('/api/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(id, req.authUser!.id);
  res.json({ ok: true });
});

app.post('/api/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.authUser!.id);
  res.json({ ok: true });
});

app.post('/api/reports', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const reportedUserId = Number(req.body?.reportedUserId);
  const reason = String(req.body?.reason ?? '').trim().slice(0, 120);
  const details = String(req.body?.details ?? '').trim().slice(0, 1000);

  const target = db.prepare('SELECT id, name FROM users WHERE id = ?').get(reportedUserId) as
    | { id: number; name: string }
    | undefined;
  if (!target || !reason) {
    res.status(400).json({ error: 'Valid reported user and reason are required.' });
    return;
  }

  const result = db
    .prepare(
      `INSERT INTO reports (reporter_id, reporter_name, reported_user_id, reported_user_name, reason, details, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`
    )
    .run(user.id, user.name, target.id, target.name, reason, details, dayFromOffset(0));

  const report = mapReportRow(
    db.prepare('SELECT * FROM reports WHERE id = ?').get(Number(result.lastInsertRowid)) as Record<string, unknown>
  );

  // Notify admins live
  const admins = db.prepare("SELECT id FROM users WHERE role = 'admin'").all() as Array<{ id: number }>;
  emitToUsers(
    admins.map((a) => a.id),
    'admin:report',
    { report }
  );
  res.status(201).json({ report });
});

app.post('/api/blocks', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const targetId = Number(req.body?.userId);
  if (!Number.isInteger(targetId) || targetId <= 0 || targetId === user.id) {
    res.status(400).json({ error: 'Invalid user ID.' });
    return;
  }
  const blocked = new Set(user.blockedUserIds);
  blocked.add(targetId);
  const next = Array.from(blocked);
  db.prepare('UPDATE users SET blocked_user_ids_json = ? WHERE id = ?').run(JSON.stringify(next), user.id);
  res.json({ blockedUserIds: next });
});

app.delete('/api/blocks/:userId', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const targetId = Number(req.params.userId);
  const next = user.blockedUserIds.filter((id) => id !== targetId);
  db.prepare('UPDATE users SET blocked_user_ids_json = ? WHERE id = ?').run(JSON.stringify(next), user.id);
  res.json({ blockedUserIds: next });
});

// =============================================================================
// Support Tickets (guest or signed-in)
// =============================================================================

app.post('/api/tickets', attachOptionalAuth, (req: AuthenticatedRequest, res: Response) => {
  if (!checkRateLimit(`ticket:${getClientIp(req)}`, 15, 60_000)) {
    res.status(429).json({ error: 'Too many submissions. Please try again shortly.' });
    return;
  }
  const user = req.authUser;
  const category = String(req.body?.category ?? 'General').trim().slice(0, 60);
  const subject = String(req.body?.subject ?? '').trim().slice(0, 140);
  const message = String(req.body?.message ?? '').trim().slice(0, 2000);
  const userName = user ? user.name : String(req.body?.guestName ?? 'Visitor').trim().slice(0, 80) || 'Visitor';
  const userEmail = user ? user.email : String(req.body?.guestEmail ?? '').trim().slice(0, 160);

  if (!subject || !message) {
    res.status(400).json({ error: 'Subject and message are required.' });
    return;
  }

  const result = db
    .prepare(
      `INSERT INTO tickets (user_id, user_name, user_email, category, subject, message, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'open', ?)`
    )
    .run(user ? user.id : 0, userName, userEmail, category, subject, message, dayFromOffset(0));

  const ticket = mapTicketRow(
    db.prepare('SELECT * FROM tickets WHERE id = ?').get(Number(result.lastInsertRowid)) as Record<string, unknown>
  );

  const admins = db.prepare("SELECT id FROM users WHERE role = 'admin'").all() as Array<{ id: number }>;
  emitToUsers(
    admins.map((a) => a.id),
    'admin:ticket',
    { ticket }
  );
  res.status(201).json({ ticket });
});

// =============================================================================
// Admin Moderation Routes
// =============================================================================

app.patch('/api/admin/users/:id/toggle-active', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  const row = db.prepare('SELECT id, active, role FROM users WHERE id = ?').get(id) as
    | { id: number; active: number; role: string }
    | undefined;
  if (!row || row.role === 'admin') {
    res.status(404).json({ error: 'Member account not found.' });
    return;
  }
  const nextActive = row.active ? 0 : 1;
  db.prepare('UPDATE users SET active = ? WHERE id = ?').run(nextActive, id);
  if (!nextActive) {
    db.prepare('DELETE FROM auth_sessions WHERE user_id = ?').run(id);
  }
  broadcastAll('user:updated', { userId: id });
  res.json({ id, active: Boolean(nextActive) });
});

app.patch('/api/admin/users/:id/toggle-verified', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  const row = db.prepare('SELECT id, email_verified FROM users WHERE id = ?').get(id) as
    | { id: number; email_verified: number }
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Member account not found.' });
    return;
  }
  const nextVerified = row.email_verified ? 0 : 1;
  db.prepare('UPDATE users SET email_verified = ? WHERE id = ?').run(nextVerified, id);
  broadcastAll('user:updated', { userId: id });
  res.json({ id, emailVerified: Boolean(nextVerified) });
});

app.post('/api/admin/reports/:id/resolve', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  const adminNote = String(req.body?.adminNote ?? '').trim().slice(0, 500);
  const deactivateAccount = Boolean(req.body?.deactivateAccount);

  const rep = db.prepare('SELECT * FROM reports WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!rep) {
    res.status(404).json({ error: 'Report not found.' });
    return;
  }

  db.prepare("UPDATE reports SET status = 'action_taken', admin_note = ? WHERE id = ?").run(adminNote, id);
  if (deactivateAccount) {
    const reportedUserId = Number(rep.reported_user_id);
    db.prepare("UPDATE users SET active = 0 WHERE id = ? AND role != 'admin'").run(reportedUserId);
    db.prepare('DELETE FROM auth_sessions WHERE user_id = ?').run(reportedUserId);
    broadcastAll('user:updated', { userId: reportedUserId });
  }

  const report = mapReportRow(db.prepare('SELECT * FROM reports WHERE id = ?').get(id) as Record<string, unknown>);
  res.json({ report });
});

app.post('/api/admin/tickets/:id/respond', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  const status = String(req.body?.status ?? 'resolved').trim().slice(0, 40);
  const adminReply = String(req.body?.adminReply ?? '').trim().slice(0, 2000);

  const row = db.prepare('SELECT * FROM tickets WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Ticket not found.' });
    return;
  }

  const repliedAt = dayFromOffset(0);
  db.prepare('UPDATE tickets SET status = ?, admin_reply = ?, replied_at = ? WHERE id = ?').run(
    status,
    adminReply,
    repliedAt,
    id
  );

  const ticket = mapTicketRow(db.prepare('SELECT * FROM tickets WHERE id = ?').get(id) as Record<string, unknown>);
  if (ticket.userId) {
    const notif = createNotification(
      ticket.userId,
      'system',
      'Support reply received',
      `Administrator responded to "${ticket.subject}".`,
      '/support'
    );
    emitToUser(ticket.userId, 'ticket:updated', { ticket });
    if (notif) emitToUser(ticket.userId, 'notification:created', { notification: notif });
  }
  res.json({ ticket });
});

app.get('/api/admin/password-resets', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT pr.id, pr.user_id, pr.expires_at, pr.attempts, pr.used, pr.created_at, u.name, u.email
       FROM password_resets pr
       JOIN users u ON u.id = pr.user_id
       WHERE pr.used = 0 AND pr.expires_at > ?
       ORDER BY pr.created_at DESC
       LIMIT 50`
    )
    .all(Date.now()) as Array<{
      id: number;
      user_id: number;
      expires_at: number;
      attempts: number;
      used: number;
      created_at: number;
      name: string;
      email: string;
    }>;

  res.json({
    requests: rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      name: r.name,
      email: r.email,
      expiresAt: r.expires_at,
      attempts: r.attempts,
      createdAt: r.created_at,
    })),
  });
});

app.post('/api/admin/users/:id/issue-reset-code', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  const userRow = db
    .prepare('SELECT id, name, email, active FROM users WHERE id = ?')
    .get(id) as { id: number; name: string; email: string; active: number } | undefined;

  if (!userRow || !userRow.active) {
    res.status(404).json({ error: 'Active member account not found.' });
    return;
  }

  const code = String(crypto.randomInt(100000, 999999));
  const codeHash = hashToken(code);
  const now = Date.now();
  const expiresAt = now + 15 * 60_000;

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare('UPDATE password_resets SET used = 1 WHERE user_id = ? AND used = 0').run(userRow.id);
    db.prepare(
      'INSERT INTO password_resets (user_id, code_hash, expires_at, attempts, used, created_at) VALUES (?, ?, ?, 0, 0, ?)'
    ).run(userRow.id, codeHash, expiresAt, now);
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  res.json({ code, email: userRow.email, name: userRow.name, expiresAt });
});

app.post('/api/admin/reset-seed', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  res.status(410).json({
    error: 'Sample seed data is disabled. SkillSwap runs exclusively with real registered users.',
  });
});

// Unknown API routes return JSON 404
app.use('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// =============================================================================
// Start HTTP + WebSocket + Vite (dev) or Static Dist (prod)
// =============================================================================

async function startServer() {
  const server = http.createServer(app);
  attachRealtimeServer(server);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  // Centralized error handler
  app.use((err: Error, _req: Request, res: Response, _next: express.NextFunction) => {
    console.error('Server error:', err);
    res.status(500).json({ error: 'An internal server error occurred.' });
  });

  server.listen(PORT, HOST, () => {
    console.log(`SkillSwap full-stack server running at http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SkillSwap server:', err);
  process.exit(1);
});
