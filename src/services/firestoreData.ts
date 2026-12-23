import type { User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import type {
  AvailabilityStatus,
  NotificationPrefs,
  PlatformReview,
  PrivacyPrefs,
  PublicUser,
  ReviewItem,
  Skill,
  UserRole,
} from '../types/skillswap';
import { newNumericId, todayIso, uidToAppId } from '../utils/firebaseHelpers';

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

export interface UserDocData {
  uid: string;
  appId: number;
  name: string;
  bio: string;
  active: boolean;
  emailVerified: boolean;
  credits: number;
  teach: Skill[];
  learn: Skill[];
  days: string[];
  timeSlots: string[];
  availabilityStatus: AvailabilityStatus;
  privacy: PrivacyPrefs;
  joinedAt: string;
}

export interface UserPrivateDocData {
  uid: string;
  email: string;
  role: UserRole;
  notificationPrefs: NotificationPrefs;
  blockedUids: string[];
  blockedUserIds: number[];
}

export function isVerifiedBootstrappedAdmin(fbUser: FirebaseUser): boolean {
  return (
    fbUser.emailVerified &&
    (fbUser.email || '').trim().toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
  );
}

export async function ensureUserDocuments(
  fbUser: FirebaseUser,
  preferredName?: string
): Promise<{ profile: UserDocData; priv: UserPrivateDocData; created: boolean }> {
  const uid = fbUser.uid;
  const userRef = doc(db, 'users', uid);
  const privRef = doc(db, 'users', uid, 'private', 'account');

  let userSnap;
  try {
    userSnap = await getDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}`);
  }

  let privSnap;
  try {
    privSnap = await getDoc(privRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}/private/account`);
  }

  if (userSnap.exists() && privSnap.exists()) {
    const profile = userSnap.data() as UserDocData;
    const priv = privSnap.data() as UserPrivateDocData;
    const effectiveRole: UserRole = isVerifiedBootstrappedAdmin(fbUser) ? 'admin' : priv.role;
    return {
      profile: { ...profile, emailVerified: profile.emailVerified || fbUser.emailVerified },
      priv: { ...priv, role: effectiveRole },
      created: false,
    };
  }

  const today = todayIso();
  const appId = uidToAppId(uid);
  const rawName = (preferredName || fbUser.displayName || fbUser.email?.split('@')[0] || 'Member')
    .trim()
    .slice(0, 100);
  const safeName = rawName.length >= 2 ? rawName : 'Member';
  const email = (fbUser.email || '').trim().toLowerCase().slice(0, 160);
  const role: UserRole = isVerifiedBootstrappedAdmin(fbUser) ? 'admin' : 'user';

  const profileData: UserDocData = userSnap.exists()
    ? (userSnap.data() as UserDocData)
    : {
        uid,
        appId,
        name: safeName,
        bio: '',
        active: true,
        emailVerified: fbUser.emailVerified === true,
        credits: 3,
        teach: [],
        learn: [],
        days: ['Mon', 'Wed', 'Fri'],
        timeSlots: ['Evening (18:00-21:00)'],
        availabilityStatus: 'online',
        privacy: DEFAULT_PRIVACY,
        joinedAt: today,
      };

  const privData: UserPrivateDocData = privSnap.exists()
    ? (privSnap.data() as UserPrivateDocData)
    : {
        uid,
        email,
        role,
        notificationPrefs: DEFAULT_NOTIF_PREFS,
        blockedUids: [],
        blockedUserIds: [],
      };

  const batch = writeBatch(db);
  if (!userSnap.exists()) {
    batch.set(userRef, {
      ...profileData,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const txId = `welcome_${uid}`;
    batch.set(doc(db, 'transactions', txId), {
      id: newNumericId(),
      ownerUid: uid,
      userId: appId,
      type: 'welcome_bonus',
      amount: 3,
      balanceAfter: 3,
      skill: 'Welcome Bonus',
      partnerName: 'SkillSwap',
      description: 'Starting virtual credits for new members',
      createdAt: today,
      serverCreatedAt: serverTimestamp(),
    });
  }
  if (!privSnap.exists()) {
    batch.set(privRef, {
      ...privData,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }

  return { profile: profileData, priv: privData, created: !userSnap.exists() };
}

export function composePublicUser(
  profile: UserDocData,
  priv: UserPrivateDocData | null,
  reviews: ReviewItem[],
  onlineSet: Set<number>,
  fbAdminOverride = false
): PublicUser {
  const userReviews = reviews.filter((r) => r.to === profile.appId);
  const rating = userReviews.length
    ? Number((userReviews.reduce((sum, r) => sum + r.stars, 0) / userReviews.length).toFixed(1))
    : 0;
  const isOnline = onlineSet.has(profile.appId);
  const availabilityStatus: AvailabilityStatus = isOnline
    ? profile.availabilityStatus === 'unavailable'
      ? 'unavailable'
      : 'online'
    : 'offline';

  return {
    id: profile.appId,
    name: profile.name,
    email: priv?.email || '',
    bio: profile.bio || '',
    role: fbAdminOverride ? 'admin' : priv?.role || 'user',
    active: Boolean(profile.active),
    emailVerified: Boolean(profile.emailVerified),
    credits: Number(profile.credits ?? 3),
    teach: Array.isArray(profile.teach) ? profile.teach : [],
    learn: Array.isArray(profile.learn) ? profile.learn : [],
    days: Array.isArray(profile.days) ? profile.days : [],
    timeSlots: Array.isArray(profile.timeSlots) ? profile.timeSlots : [],
    availabilityStatus,
    privacy: profile.privacy || DEFAULT_PRIVACY,
    notificationPrefs: priv?.notificationPrefs || DEFAULT_NOTIF_PREFS,
    blockedUserIds: priv?.blockedUserIds || [],
    joinedAt: profile.joinedAt || todayIso(),
    reviewCount: userReviews.length,
    reviews: userReviews,
    rating,
  };
}

export function mapReviewDoc(data: DocumentData): ReviewItem {
  return {
    id: Number(data.id),
    to: Number(data.to),
    from: Number(data.from),
    fromName: String(data.fromName || 'Member'),
    session: data.session !== null && data.session !== undefined ? Number(data.session) : null,
    stars: Number(data.stars),
    text: String(data.text || ''),
    createdAt: String(data.createdAt || todayIso()),
  };
}

export function mapPlatformReviewDoc(data: DocumentData): PlatformReview {
  return {
    id: Number(data.id),
    userId: data.userId !== null && data.userId !== undefined ? Number(data.userId) : null,
    authorName: String(data.authorName || 'Member'),
    stars: Number(data.stars),
    comment: String(data.comment || ''),
    createdAt: String(data.createdAt || todayIso()),
  };
}

export async function fetchPlatformReviews(): Promise<{
  count: number;
  average: number;
  reviews: PlatformReview[];
}> {
  const path = 'platformReviews';
  try {
    const q = query(collection(db, path), where('stars', '>=', 1), orderBy('stars', 'desc'), limit(50));
    const snap = await getDocs(q);
    const reviews = snap.docs
      .map((d) => mapPlatformReviewDoc(d.data()))
      .sort((a, b) => b.id - a.id);
    const count = reviews.length;
    const average = count
      ? Number((reviews.reduce((sum, r) => sum + r.stars, 0) / count).toFixed(1))
      : 0;
    return { count, average, reviews };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function submitPlatformReview(
  uid: string,
  userId: number,
  authorName: string,
  stars: number,
  comment: string
): Promise<PlatformReview> {
  const id = newNumericId();
  const createdAt = todayIso();
  const docId = `pr_${uid}_${id}`;
  const safeName = authorName.trim().slice(0, 100) || 'Member';
  const safeComment = comment.trim().slice(0, 1000);
  const safeStars = Math.min(5, Math.max(1, Math.round(stars)));

  try {
    await setDoc(doc(db, 'platformReviews', docId), {
      id,
      userUid: uid,
      userId,
      authorName: safeName,
      stars: safeStars,
      comment: safeComment,
      createdAt,
      serverCreatedAt: serverTimestamp(),
    });
    return { id, userId, authorName: safeName, stars: safeStars, comment: safeComment, createdAt };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `platformReviews/${docId}`);
  }
}

export function sanitizeHttpUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString().slice(0, 500);
  } catch {
    return null;
  }
}

export function hasPersonalContact(text: string): boolean {
  return (
    /(\+?\d[\d\s\-()]{7,}\d)/.test(text) ||
    /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(text) ||
    /\b(whatsapp|telegram|insta|instagram\.com|wa\.me|t\.me)\b/i.test(text)
  );
}
