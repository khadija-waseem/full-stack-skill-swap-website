import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  AvailabilityStatus,
  ChatMessage,
  CreditTransaction,
  LearningGoal,
  LearningResource,
  NotificationItem,
  NotificationPrefs,
  PlatformReview,
  PrivacyPrefs,
  PublicUser,
  ReviewItem,
  SessionRecord,
  Skill,
  SupportTicket,
  User,
  UserReport,
} from '../src/types/skillswap';

const DB_DIR = path.resolve(process.env.DB_DIR || path.join(process.cwd(), 'data'));
const DB_PATH = path.resolve(process.env.DB_PATH || path.join(DB_DIR, 'skillswap.db'));

fs.mkdirSync(DB_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);

// Ensure every write flushes directly into skillswap.db (avoids lost accounts if -wal/-shm files aren't preserved across restarts)
try {
  db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
} catch {
  // Ignore if not previously in WAL mode
}
db.exec('PRAGMA journal_mode = DELETE;');
db.exec('PRAGMA synchronous = FULL;');
db.exec('PRAGMA foreign_keys = ON;');

export function dayFromOffset(offset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toISOString().slice(0, 10);
}

export function hashPassword(raw: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(raw, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(raw: string, stored?: string | null): boolean {
  if (!stored || !raw) return false;
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hex] = parts;
  if (!salt || !hex) return false;
  const expected = Buffer.from(hex, 'hex');
  const actual = crypto.scryptSync(raw, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function hasPersonalContact(text: string): boolean {
  return (
    /(\+?\d[\d\s\-()]{7,}\d)/.test(text) ||
    /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(text) ||
    /\b(whatsapp|telegram|insta|instagram\.com|wa\.me|t\.me)\b/i.test(text)
  );
}

export function threadKey(a: number, b: number): string {
  return [a, b].sort((x, y) => x - y).join('-');
}

export function initSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      bio TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
      active INTEGER NOT NULL DEFAULT 1,
      email_verified INTEGER NOT NULL DEFAULT 0,
      verification_code TEXT,
      credits INTEGER NOT NULL DEFAULT 3,
      teach_json TEXT NOT NULL DEFAULT '[]',
      learn_json TEXT NOT NULL DEFAULT '[]',
      days_json TEXT NOT NULL DEFAULT '[]',
      time_slots_json TEXT NOT NULL DEFAULT '[]',
      availability_status TEXT NOT NULL DEFAULT 'online' CHECK (availability_status IN ('online', 'unavailable', 'offline')),
      privacy_json TEXT NOT NULL,
      notification_prefs_json TEXT NOT NULL,
      blocked_user_ids_json TEXT NOT NULL DEFAULT '[]',
      joined_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS auth_sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      code_hash TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      used INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id, used, expires_at);

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      teacher_id INTEGER NOT NULL,
      learner_id INTEGER NOT NULL,
      skill TEXT NOT NULL,
      date TEXT NOT NULL,
      time TEXT NOT NULL,
      duration_mins INTEGER NOT NULL DEFAULT 60,
      notes TEXT NOT NULL DEFAULT '',
      exchange_mode TEXT NOT NULL DEFAULT 'mutual' CHECK (exchange_mode IN ('mutual', 'credit')),
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'completed', 'cancelled')),
      created_by INTEGER NOT NULL,
      cancel_reason TEXT,
      rescheduled_from TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (teacher_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (learner_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      thread_key TEXT NOT NULL,
      sender_id INTEGER NOT NULL,
      recipient_id INTEGER NOT NULL,
      text TEXT NOT NULL,
      resource_id INTEGER,
      created_at_ms INTEGER NOT NULL,
      FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (recipient_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_messages_thread ON messages(thread_key, created_at_ms);

    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      to_user_id INTEGER NOT NULL,
      from_user_id INTEGER NOT NULL,
      session_id INTEGER,
      stars INTEGER NOT NULL CHECK (stars >= 1 AND stars <= 5),
      text TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (to_user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (from_user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_reviews_to_user ON reviews(to_user_id, id DESC);

    CREATE TABLE IF NOT EXISTS platform_reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      author_name TEXT NOT NULL,
      stars INTEGER NOT NULL CHECK (stars >= 1 AND stars <= 5),
      comment TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      amount INTEGER NOT NULL,
      balance_after INTEGER NOT NULL,
      skill TEXT NOT NULL,
      partner_name TEXT NOT NULL,
      session_id INTEGER,
      description TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_transactions_user ON transactions(user_id, id DESC);

    CREATE TABLE IF NOT EXISTS goals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      skill TEXT NOT NULL,
      target_level TEXT NOT NULL,
      target_sessions INTEGER NOT NULL,
      completed_sessions INTEGER NOT NULL DEFAULT 0,
      deadline TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS resources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      owner_name TEXT NOT NULL,
      shared_with_id INTEGER,
      shared_with_name TEXT NOT NULL,
      title TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('document', 'link', 'note')),
      skill TEXT NOT NULL,
      url TEXT,
      content TEXT NOT NULL DEFAULT '',
      file_name TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      link_view TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, id DESC);

    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reporter_id INTEGER NOT NULL,
      reporter_name TEXT NOT NULL,
      reported_user_id INTEGER NOT NULL,
      reported_user_name TEXT NOT NULL,
      reason TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      admin_note TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL DEFAULT 0,
      user_name TEXT NOT NULL,
      user_email TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      admin_reply TEXT,
      replied_at TEXT,
      created_at TEXT NOT NULL
    );
  `);

  // Migrate existing DBs where reviews.session_id may have been NOT NULL
  try {
    const info = db.prepare('PRAGMA table_info(reviews)').all() as Array<{
      name: string;
      notnull: number;
    }>;
    const sessionCol = info.find((c) => c.name === 'session_id');
    if (sessionCol && sessionCol.notnull === 1) {
      db.exec(`
        BEGIN IMMEDIATE;
        CREATE TABLE reviews_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          to_user_id INTEGER NOT NULL,
          from_user_id INTEGER NOT NULL,
          session_id INTEGER,
          stars INTEGER NOT NULL CHECK (stars >= 1 AND stars <= 5),
          text TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL,
          FOREIGN KEY (to_user_id) REFERENCES users(id) ON DELETE CASCADE,
          FOREIGN KEY (from_user_id) REFERENCES users(id) ON DELETE CASCADE,
          FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
        );
        INSERT INTO reviews_new (id, to_user_id, from_user_id, session_id, stars, text, created_at)
        SELECT id, to_user_id, from_user_id, session_id, stars, text, created_at FROM reviews;
        DROP TABLE reviews;
        ALTER TABLE reviews_new RENAME TO reviews;
        CREATE INDEX IF NOT EXISTS idx_reviews_to_user ON reviews(to_user_id, id DESC);
        COMMIT;
      `);
    }
  } catch {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // Ignore rollback error if no active transaction
    }
  }
}

export const DEFAULT_PRIVACY: PrivacyPrefs = {
  showBio: true,
  showAvailability: true,
  showReviews: true,
  showOnlineStatus: true,
};

export const DEFAULT_NOTIF_PREFS: NotificationPrefs = {
  sessionRequests: true,
  sessionUpdates: true,
  messages: true,
  approachingReminders: true,
  credits: true,
  reviews: true,
};

export interface UserRow {
  id: number;
  name: string;
  email: string;
  password_hash: string;
  bio: string;
  role: 'user' | 'admin';
  active: number;
  email_verified: number;
  verification_code: string | null;
  credits: number;
  teach_json: string;
  learn_json: string;
  days_json: string;
  time_slots_json: string;
  availability_status: AvailabilityStatus;
  privacy_json: string;
  notification_prefs_json: string;
  blocked_user_ids_json: string;
  joined_at: string;
}

function safeJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function mapUserRow(row: UserRow): User {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    bio: row.bio,
    role: row.role,
    active: Boolean(row.active),
    emailVerified: Boolean(row.email_verified),
    credits: row.credits,
    teach: safeJson<Skill[]>(row.teach_json, []),
    learn: safeJson<Skill[]>(row.learn_json, []),
    days: safeJson<string[]>(row.days_json, []),
    timeSlots: safeJson<string[]>(row.time_slots_json, []),
    availabilityStatus: row.availability_status,
    privacy: safeJson<PrivacyPrefs>(row.privacy_json, DEFAULT_PRIVACY),
    notificationPrefs: safeJson<NotificationPrefs>(row.notification_prefs_json, DEFAULT_NOTIF_PREFS),
    blockedUserIds: safeJson<number[]>(row.blocked_user_ids_json, []),
    joinedAt: row.joined_at,
  };
}

export function mapSessionRow(row: Record<string, unknown>): SessionRecord {
  return {
    id: Number(row.id),
    teacherId: Number(row.teacher_id),
    learnerId: Number(row.learner_id),
    skill: String(row.skill),
    date: String(row.date),
    time: String(row.time),
    durationMins: Number(row.duration_mins),
    notes: String(row.notes || ''),
    exchangeMode: row.exchange_mode === 'credit' ? 'credit' : 'mutual',
    status: String(row.status) as SessionRecord['status'],
    by: Number(row.created_by),
    cancelReason: row.cancel_reason ? String(row.cancel_reason) : undefined,
    rescheduledFrom: row.rescheduled_from ? String(row.rescheduled_from) : undefined,
    createdAt: String(row.created_at),
  };
}

export function mapMessageRow(row: Record<string, unknown>): ChatMessage {
  return {
    id: Number(row.id),
    from: Number(row.sender_id),
    text: String(row.text),
    resourceId: row.resource_id !== null && row.resource_id !== undefined ? Number(row.resource_id) : null,
    at: Number(row.created_at_ms),
  };
}

export function mapTxRow(row: Record<string, unknown>): CreditTransaction {
  return {
    id: Number(row.id),
    userId: Number(row.user_id),
    type: String(row.type),
    amount: Number(row.amount),
    balanceAfter: Number(row.balance_after),
    skill: String(row.skill),
    partnerName: String(row.partner_name),
    sessionId: row.session_id !== null && row.session_id !== undefined ? Number(row.session_id) : undefined,
    description: String(row.description),
    createdAt: String(row.created_at),
  };
}

export function mapGoalRow(row: Record<string, unknown>): LearningGoal {
  return {
    id: Number(row.id),
    userId: Number(row.user_id),
    skill: String(row.skill),
    targetLevel: String(row.target_level) as LearningGoal['targetLevel'],
    targetSessions: Number(row.target_sessions),
    completedSessions: Number(row.completed_sessions),
    deadline: String(row.deadline),
    notes: String(row.notes || ''),
    createdAt: String(row.created_at),
  };
}

export function mapResourceRow(row: Record<string, unknown>): LearningResource {
  return {
    id: Number(row.id),
    ownerId: Number(row.owner_id),
    ownerName: String(row.owner_name),
    sharedWithId: row.shared_with_id !== null && row.shared_with_id !== undefined ? Number(row.shared_with_id) : null,
    sharedWithName: String(row.shared_with_name),
    title: String(row.title),
    type: String(row.type) as LearningResource['type'],
    skill: String(row.skill),
    url: row.url ? String(row.url) : undefined,
    content: String(row.content || ''),
    fileName: row.file_name ? String(row.file_name) : undefined,
    createdAt: String(row.created_at),
  };
}

export function mapNotifRow(row: Record<string, unknown>): NotificationItem {
  return {
    id: Number(row.id),
    userId: Number(row.user_id),
    category: String(row.category),
    title: String(row.title),
    message: String(row.message),
    linkView: String(row.link_view),
    read: Boolean(row.is_read),
    createdAt: String(row.created_at),
  };
}

export function mapReportRow(row: Record<string, unknown>): UserReport {
  return {
    id: Number(row.id),
    reporterId: Number(row.reporter_id),
    reporterName: String(row.reporter_name),
    reportedUserId: Number(row.reported_user_id),
    reportedUserName: String(row.reported_user_name),
    reason: String(row.reason),
    details: String(row.details || ''),
    status: String(row.status),
    adminNote: row.admin_note ? String(row.admin_note) : undefined,
    createdAt: String(row.created_at),
  };
}

export function mapTicketRow(row: Record<string, unknown>): SupportTicket {
  return {
    id: Number(row.id),
    userId: Number(row.user_id),
    userName: String(row.user_name),
    userEmail: String(row.user_email || ''),
    category: String(row.category),
    subject: String(row.subject),
    message: String(row.message),
    status: String(row.status),
    adminReply: row.admin_reply ? String(row.admin_reply) : undefined,
    repliedAt: row.replied_at ? String(row.replied_at) : undefined,
    createdAt: String(row.created_at),
  };
}

export function mapPlatformReviewRow(row: Record<string, unknown>): PlatformReview {
  return {
    id: Number(row.id),
    userId: row.user_id !== null && row.user_id !== undefined ? Number(row.user_id) : null,
    authorName: String(row.author_name),
    stars: Number(row.stars),
    comment: String(row.comment || ''),
    createdAt: String(row.created_at),
  };
}

export function getPublicUser(userId: number, onlineIds?: Set<number>): PublicUser | null {
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as UserRow | undefined;
  if (!row) return null;
  return buildPublicUser(row, onlineIds);
}

export function buildPublicUser(row: UserRow, onlineIds?: Set<number>): PublicUser {
  const user = mapUserRow(row);
  // STRICT REAL-TIME PRESENCE:
  // Only show 'online' (or 'unavailable' if user toggled busy) when ACTUALLY connected via WebSocket!
  if (onlineIds?.has(user.id)) {
    user.availabilityStatus = user.availabilityStatus === 'unavailable' ? 'unavailable' : 'online';
  } else {
    user.availabilityStatus = 'offline';
  }

  const reviewRows = db
    .prepare(
      `SELECT r.id, r.to_user_id, r.from_user_id, r.session_id, r.stars, r.text, r.created_at, u.name AS from_name
       FROM reviews r
       LEFT JOIN users u ON u.id = r.from_user_id
       WHERE r.to_user_id = ?
       ORDER BY r.id DESC`
    )
    .all(user.id) as Array<Record<string, unknown>>;

  const reviews: ReviewItem[] = reviewRows.map((r) => ({
    id: Number(r.id),
    to: Number(r.to_user_id),
    from: Number(r.from_user_id),
    fromName: r.from_name ? String(r.from_name) : 'Member',
    session: r.session_id !== null && r.session_id !== undefined ? Number(r.session_id) : null,
    stars: Number(r.stars),
    text: String(r.text || ''),
    createdAt: String(r.created_at),
  }));

  const rating = reviews.length
    ? Number((reviews.reduce((sum, r) => sum + r.stars, 0) / reviews.length).toFixed(1))
    : 0;

  return {
    ...user,
    reviewCount: reviews.length,
    reviews,
    rating,
  };
}

export function createNotification(
  userId: number,
  category: string,
  title: string,
  message: string,
  linkView: string
): NotificationItem | null {
  const row = db.prepare('SELECT notification_prefs_json FROM users WHERE id = ?').get(userId) as
    | { notification_prefs_json: string }
    | undefined;
  if (!row) return null;
  const p = safeJson<NotificationPrefs>(row.notification_prefs_json, DEFAULT_NOTIF_PREFS);
  if (category === 'session_request' && !p.sessionRequests) return null;
  if (category === 'session_update' && !p.sessionUpdates) return null;
  if (category === 'message' && !p.messages) return null;
  if (category === 'reminder' && !p.approachingReminders) return null;
  if (category === 'credit' && !p.credits) return null;
  if (category === 'review' && !p.reviews) return null;

  const createdAt = dayFromOffset(0);
  const result = db
    .prepare(
      `INSERT INTO notifications (user_id, category, title, message, link_view, is_read, created_at)
       VALUES (?, ?, ?, ?, ?, 0, ?)`
    )
    .run(userId, category, title, message, linkView, createdAt);

  return {
    id: Number(result.lastInsertRowid),
    userId,
    category,
    title,
    message,
    linkView,
    read: false,
    createdAt,
  };
}

export function sanitizeUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

// Keep database strictly real-users-only (no dummy accounts or fake reviews seeded)
initSchema();

// Safeguard: remove legacy sample seed accounts if an older snapshot ever restores them
const LEGACY_SEED_EMAILS = [
  'admin@skillswap.pk',
  'ali.raza@skillswap.pk',
  'sara.khan@skillswap.pk',
  'hamza.tariq@skillswap.pk',
  'ayesha.noor@skillswap.pk',
  'bilal.ahmed@skillswap.pk',
  'zainab.fatima@skillswap.pk',
];
try {
  const placeholders = LEGACY_SEED_EMAILS.map(() => '?').join(', ');
  const existingLegacy = db
    .prepare(`SELECT COUNT(*) AS cnt FROM users WHERE email IN (${placeholders})`)
    .get(...LEGACY_SEED_EMAILS) as { cnt: number };
  if (existingLegacy.cnt > 0) {
    db.exec('BEGIN IMMEDIATE;');
    db.prepare(`DELETE FROM users WHERE email IN (${placeholders})`).run(...LEGACY_SEED_EMAILS);
    db.prepare('DELETE FROM tickets WHERE user_id NOT IN (SELECT id FROM users)').run();
    db.prepare(
      'DELETE FROM reports WHERE reporter_id NOT IN (SELECT id FROM users) OR reported_user_id NOT IN (SELECT id FROM users)'
    ).run();
    db.prepare('DELETE FROM transactions WHERE user_id NOT IN (SELECT id FROM users)').run();
    db.exec('COMMIT;');
  }
} catch {
  try {
    db.exec('ROLLBACK;');
  } catch {
    // Ignore rollback error if no active transaction
  }
}
