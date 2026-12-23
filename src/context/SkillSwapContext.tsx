import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword as fbUpdatePassword,
  updateProfile as fbUpdateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import {
  composePublicUser,
  DEFAULT_NOTIF_PREFS,
  DEFAULT_PRIVACY,
  ensureUserDocuments,
  hasPersonalContact,
  isVerifiedBootstrappedAdmin,
  mapReviewDoc,
  sanitizeHttpUrl,
  type UserDocData,
  type UserPrivateDocData,
} from '../services/firestoreData';
import {
  MAX_RESOURCE_BASE64_CHARS,
  MAX_RESOURCE_FILE_BYTES,
  sanitizeFileName,
  triggerBase64Download,
  type UploadedResourceFile,
} from '../utils/resourceFiles';
import type {
  AvailabilityStatus,
  ChatMessage,
  CreditTransaction,
  EnrichedSession,
  LearningGoal,
  LearningResource,
  NotificationItem,
  NotificationPrefs,
  PrivacyPrefs,
  PublicUser,
  ResourceType,
  ReviewItem,
  SessionRecord,
  SessionStatus,
  Skill,
  SkillLevel,
  SkillMatch,
  SupportTicket,
  ToastItem,
  UserReport,
} from '../types/skillswap';
import { formatFirebaseAuthError, newNumericId, todayIso, uidToAppId } from '../utils/firebaseHelpers';

const LEVEL_RANK: Record<SkillLevel, number> = { Beginner: 1, Intermediate: 2, Advanced: 3 };

export interface CallSignalEvent {
  event: string;
  payload: Record<string, unknown> & { fromUserId?: number; fromName?: string };
  at: number;
}

export interface ActiveCallState {
  partnerId: number;
  partnerName: string;
  callType: 'audio' | 'video';
  isInitiator: boolean;
}

export interface IncomingCallState {
  fromUserId: number;
  fromName: string;
  callType: 'audio' | 'video';
}

export interface RatingPromptState {
  targetUserId: number;
  targetName: string;
  sessionId: number | null;
  contextLabel: string;
}

type SignalListener = (sig: CallSignalEvent) => void;

interface StoredSession extends SessionRecord {
  docId: string;
  teacherUid: string;
  learnerUid: string;
  participantUids: string[];
  byUid: string;
}

interface StoredMessage extends ChatMessage {
  docId: string;
  threadKey: string;
  senderUid: string;
  recipientUid: string;
}

interface StoredGoal extends LearningGoal {
  docId: string;
}

interface StoredResource extends LearningResource {
  docId: string;
  ownerUid: string;
}

interface StoredNotif extends NotificationItem {
  docId: string;
}

interface StoredReport extends UserReport {
  docId: string;
}

interface StoredTicket extends SupportTicket {
  docId: string;
}

interface SkillSwapContextValue {
  loading: boolean;
  loadError: string | null;
  retryLoad: () => Promise<void>;
  resetDemoData: () => Promise<void>;
  currentUser: PublicUser | null;
  onlineUserIds: number[];
  wsConnected: boolean;
  toasts: ToastItem[];
  addToast: (message: string, tone?: ToastItem['tone']) => void;
  dismissToast: (id: number) => void;

  // Real-time signaling & global calls
  sendSignal: (targetUserId: number, event: string, payload?: Record<string, unknown>) => boolean;
  subscribeSignals: (listener: SignalListener) => () => void;
  activeCall: ActiveCallState | null;
  incomingCall: IncomingCallState | null;
  startCall: (partnerId: number, partnerName: string, callType: 'audio' | 'video') => void;
  acceptIncomingCall: () => void;
  declineIncomingCall: () => void;
  endCall: (didConnect?: boolean) => void;

  // Post-interaction rating prompt
  ratingPrompt: RatingPromptState | null;
  openRatingPrompt: (prompt: RatingPromptState) => void;
  dismissRatingPrompt: () => void;

  // Auth & Profile
  login: (email: string, password: string) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (payload: { name: string; bio: string; days: string[]; timeSlots: string[] }) => Promise<void>;
  updateAvailabilityStatus: (status: AvailabilityStatus) => Promise<void>;
  requestVerificationCode: () => Promise<string>;
  verifyEmailCode: (code: string) => Promise<void>;
  updatePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  updatePrivacy: (privacy: PrivacyPrefs) => Promise<void>;
  updateNotificationPrefs: (prefs: NotificationPrefs) => Promise<void>;

  // Skills & Matching
  addSkill: (payload: { type: 'teach' | 'learn'; name: string; level: SkillLevel; category: string }) => Promise<void>;
  removeSkill: (type: 'teach' | 'learn', name: string) => Promise<void>;
  allMembers: PublicUser[];
  matches: SkillMatch[];

  // Sessions & Reviews
  sessions: EnrichedSession[];
  requestSession: (payload: {
    partnerId: number;
    skill: string;
    date: string;
    time: string;
    notes: string;
    exchangeMode: 'mutual' | 'credit';
  }) => Promise<void>;
  updateSessionStatus: (id: number, status: SessionStatus) => Promise<void>;
  rescheduleSession: (id: number, date: string, time: string, note: string) => Promise<void>;
  cancelSession: (id: number, reason: string) => Promise<void>;
  addReview: (sessionId: number | null, stars: number, text: string, targetUserId?: number) => Promise<void>;

  // Messaging & Calling
  contacts: PublicUser[];
  getThread: (partnerId: number) => ChatMessage[];
  sendMessage: (partnerId: number, text: string, resourceId?: number | null) => Promise<void>;

  // Credits, Goals, Resources
  transactions: CreditTransaction[];
  goals: LearningGoal[];
  addGoal: (payload: { skill: string; targetLevel: SkillLevel; targetSessions: number; deadline: string; notes: string }) => Promise<void>;
  updateGoal: (id: number, completedSessions: number) => Promise<void>;
  deleteGoal: (id: number) => Promise<void>;
  resources: LearningResource[];
  addResource: (payload: {
    title: string;
    type: ResourceType;
    skill: string;
    sharedWithId: number | null;
    url?: string;
    content: string;
    file?: UploadedResourceFile | null;
  }) => Promise<void>;
  downloadResourceFile: (id: number) => Promise<void>;
  deleteResource: (id: number) => Promise<void>;

  // Notifications & Safety
  notifications: NotificationItem[];
  markNotificationRead: (id: number) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  reportUser: (reportedUserId: number, reason: string, details: string) => Promise<void>;
  blockUser: (userId: number) => Promise<void>;
  unblockUser: (userId: number) => Promise<void>;
  blockedUsers: PublicUser[];

  // Support & Admin
  supportTickets: SupportTicket[];
  submitSupportTicket: (payload: {
    category: string;
    subject: string;
    message: string;
    guestName?: string;
    guestEmail?: string;
  }) => Promise<void>;
  adminUsers: PublicUser[];
  adminReports: UserReport[];
  adminTickets: SupportTicket[];
  adminToggleUser: (id: number) => Promise<void>;
  adminToggleVerified: (id: number) => Promise<void>;
  adminResolveReport: (id: number, adminNote: string, deactivateAccount: boolean) => Promise<void>;
  adminRespondTicket: (id: number, status: string, adminReply: string) => Promise<void>;
}

const SkillSwapContext = createContext<SkillSwapContextValue | null>(null);

function threadKeyFor(a: number, b: number): string {
  return [a, b].sort((x, y) => x - y).join('-');
}

function mapSessionData(docId: string, d: DocumentData): StoredSession {
  return {
    docId,
    id: Number(d.id),
    teacherId: Number(d.teacherId),
    learnerId: Number(d.learnerId),
    teacherUid: String(d.teacherUid),
    learnerUid: String(d.learnerUid),
    participantUids: Array.isArray(d.participantUids) ? d.participantUids.map(String) : [],
    skill: String(d.skill),
    date: String(d.date),
    time: String(d.time),
    durationMins: Number(d.durationMins || 60),
    notes: String(d.notes || ''),
    exchangeMode: d.exchangeMode === 'credit' ? 'credit' : 'mutual',
    status: String(d.status) as SessionStatus,
    by: Number(d.by),
    byUid: String(d.byUid),
    cancelReason: d.cancelReason ? String(d.cancelReason) : undefined,
    rescheduledFrom: d.rescheduledFrom ? String(d.rescheduledFrom) : undefined,
    createdAt: String(d.createdAt || todayIso()),
  };
}

export const SkillSwapProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const [myProfile, setMyProfile] = useState<UserDocData | null>(null);
  const [myPrivate, setMyPrivate] = useState<UserPrivateDocData | null>(null);
  const [rawUsers, setRawUsers] = useState<UserDocData[]>([]);
  const [rawReviews, setRawReviews] = useState<ReviewItem[]>([]);
  const [rawSessions, setRawSessions] = useState<StoredSession[]>([]);
  const [rawMessages, setRawMessages] = useState<StoredMessage[]>([]);
  const [transactions, setTransactions] = useState<CreditTransaction[]>([]);
  const [rawGoals, setRawGoals] = useState<StoredGoal[]>([]);
  const [rawResources, setRawResources] = useState<StoredResource[]>([]);
  const [rawNotifs, setRawNotifs] = useState<StoredNotif[]>([]);
  const [rawReports, setRawReports] = useState<StoredReport[]>([]);
  const [rawTickets, setRawTickets] = useState<StoredTicket[]>([]);

  const [onlineUserIds, setOnlineUserIds] = useState<number[]>([]);
  const [wsConnected, setWsConnected] = useState(false);
  const [activeCall, setActiveCall] = useState<ActiveCallState | null>(null);
  const [incomingCall, setIncomingCall] = useState<IncomingCallState | null>(null);
  const [ratingPrompt, setRatingPrompt] = useState<RatingPromptState | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const signalListenersRef = useRef<Set<SignalListener>>(new Set());
  const reconnectTimerRef = useRef<number | null>(null);
  const prevSessionsRef = useRef<Map<string, SessionStatus>>(new Map());
  const reviewPromptedInitRef = useRef(false);

  const addToast = useCallback((message: string, tone: ToastItem['tone'] = 'dark') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const clearWorkspace = useCallback(() => {
    setMyProfile(null);
    setMyPrivate(null);
    setRawUsers([]);
    setRawReviews([]);
    setRawSessions([]);
    setRawMessages([]);
    setTransactions([]);
    setRawGoals([]);
    setRawResources([]);
    setRawNotifs([]);
    setRawReports([]);
    setRawTickets([]);
    setOnlineUserIds([]);
    prevSessionsRef.current = new Map();
    reviewPromptedInitRef.current = false;
  }, []);

  const hydrateAuthUser = useCallback(
    async (user: FirebaseUser, preferredName?: string) => {
      try {
        const { profile, priv } = await ensureUserDocuments(user, preferredName);
        setMyProfile(profile);
        setMyPrivate(priv);
        setLoadError(null);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to load your profile from Firebase.';
        setLoadError(message);
      } finally {
        setLoading(false);
      }
    },
    []
  );

  // Firebase Auth readiness gate
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFbUser(user);
      setAuthReady(true);
      if (!user) {
        clearWorkspace();
        setLoadError(null);
        setLoading(false);
      } else {
        setLoading(true);
        void hydrateAuthUser(user);
      }
    });
    return unsub;
  }, [clearWorkspace, hydrateAuthUser]);

  const myUid = fbUser?.uid ?? null;
  const isAdmin = useMemo(() => {
    if (!fbUser) return false;
    return isVerifiedBootstrappedAdmin(fbUser) || myPrivate?.role === 'admin';
  }, [fbUser, myPrivate]);

  // Firestore real-time subscriptions (strictly gated on authReady && myUid && myProfile)
  useEffect(() => {
    if (!authReady || !myUid || !myProfile) return;
    const unsubs: Array<() => void> = [];

    // 1. Own public profile
    unsubs.push(
      onSnapshot(
        doc(db, 'users', myUid),
        (snap) => {
          if (snap.exists()) setMyProfile(snap.data() as UserDocData);
        },
        (err) => handleFirestoreError(err, OperationType.GET, `users/${myUid}`)
      )
    );

    // 2. Own private account doc
    unsubs.push(
      onSnapshot(
        doc(db, 'users', myUid, 'private', 'account'),
        (snap) => {
          if (snap.exists()) setMyPrivate(snap.data() as UserPrivateDocData);
        },
        (err) => handleFirestoreError(err, OperationType.GET, `users/${myUid}/private/account`)
      )
    );

    // 3. Members directory (active members for users; all for admins)
    const usersQ = isAdmin
      ? query(collection(db, 'users'), limit(150))
      : query(collection(db, 'users'), where('active', '==', true), limit(100));
    unsubs.push(
      onSnapshot(
        usersQ,
        (snap) => {
          setRawUsers(snap.docs.map((d) => d.data() as UserDocData));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'users')
      )
    );

    // 4. Reviews
    unsubs.push(
      onSnapshot(
        query(collection(db, 'reviews'), where('stars', '>=', 1), limit(200)),
        (snap) => {
          const list = snap.docs.map((d) => mapReviewDoc(d.data())).sort((a, b) => b.id - a.id);
          setRawReviews(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'reviews')
      )
    );

    // 5. Sessions (participant or admin)
    const sessQ = isAdmin
      ? query(collection(db, 'sessions'), limit(150))
      : query(collection(db, 'sessions'), where('participantUids', 'array-contains', myUid), limit(100));
    unsubs.push(
      onSnapshot(
        sessQ,
        (snap) => {
          const list = snap.docs.map((d) => mapSessionData(d.id, d.data()));
          if (reviewPromptedInitRef.current) {
            list.forEach((s) => {
              const prevStatus = prevSessionsRef.current.get(s.docId);
              if (s.status === 'completed' && prevStatus && prevStatus !== 'completed') {
                const partnerUid = s.teacherUid === myUid ? s.learnerUid : s.teacherUid;
                const partnerId = s.teacherUid === myUid ? s.learnerId : s.teacherId;
                const partnerName = rawUsers.find((u) => u.uid === partnerUid)?.name || 'Partner';
                setRatingPrompt((cur) =>
                  cur ?? {
                    targetUserId: partnerId,
                    targetName: partnerName,
                    sessionId: s.id,
                    contextLabel: `your completed ${s.skill} session`,
                  }
                );
              }
            });
          }
          const nextMap = new Map<string, SessionStatus>();
          list.forEach((s) => nextMap.set(s.docId, s.status));
          prevSessionsRef.current = nextMap;
          reviewPromptedInitRef.current = true;
          setRawSessions(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'sessions')
      )
    );

    // 6. Messages
    unsubs.push(
      onSnapshot(
        query(collection(db, 'messages'), where('participantUids', 'array-contains', myUid), limit(250)),
        (snap) => {
          const list: StoredMessage[] = snap.docs
            .map((d) => {
              const data = d.data();
              return {
                docId: d.id,
                id: Number(data.id),
                threadKey: String(data.threadKey),
                senderUid: String(data.senderUid),
                recipientUid: String(data.recipientUid),
                from: Number(data.from),
                text: String(data.text),
                resourceId: data.resourceId !== null && data.resourceId !== undefined ? Number(data.resourceId) : null,
                at: Number(data.at),
              };
            })
            .sort((a, b) => a.at - b.at);
          setRawMessages(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'messages')
      )
    );

    // 7. Transactions (own ledger)
    unsubs.push(
      onSnapshot(
        query(collection(db, 'transactions'), where('ownerUid', '==', myUid), limit(100)),
        (snap) => {
          const list: CreditTransaction[] = snap.docs
            .map((d) => {
              const data = d.data();
              return {
                id: Number(data.id),
                userId: Number(data.userId),
                type: String(data.type),
                amount: Number(data.amount),
                balanceAfter: Number(data.balanceAfter),
                skill: String(data.skill),
                partnerName: String(data.partnerName),
                sessionId: data.sessionId ? Number(data.sessionId) : undefined,
                description: String(data.description || ''),
                createdAt: String(data.createdAt || todayIso()),
              };
            })
            .sort((a, b) => b.id - a.id);
          setTransactions(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'transactions')
      )
    );

    // 8. Goals (own)
    unsubs.push(
      onSnapshot(
        query(collection(db, 'goals'), where('ownerUid', '==', myUid), limit(100)),
        (snap) => {
          const list: StoredGoal[] = snap.docs
            .map((d) => {
              const data = d.data();
              return {
                docId: d.id,
                id: Number(data.id),
                userId: Number(data.userId),
                skill: String(data.skill),
                targetLevel: String(data.targetLevel) as SkillLevel,
                targetSessions: Number(data.targetSessions),
                completedSessions: Number(data.completedSessions),
                deadline: String(data.deadline),
                notes: String(data.notes || ''),
                createdAt: String(data.createdAt || todayIso()),
              };
            })
            .sort((a, b) => b.id - a.id);
          setRawGoals(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'goals')
      )
    );

    // 9. Resources
    unsubs.push(
      onSnapshot(
        query(collection(db, 'resources'), where('visibleUids', 'array-contains', myUid), limit(100)),
        (snap) => {
          const list: StoredResource[] = snap.docs
            .map((d) => {
              const data = d.data();
              return {
                docId: d.id,
                ownerUid: String(data.ownerUid),
                id: Number(data.id),
                ownerId: Number(data.ownerId),
                ownerName: String(data.ownerName),
                sharedWithId: data.sharedWithId ? Number(data.sharedWithId) : null,
                sharedWithName: String(data.sharedWithName || 'Personal'),
                title: String(data.title),
                type: String(data.type) as ResourceType,
                skill: String(data.skill),
                url: data.url ? String(data.url) : undefined,
                content: String(data.content || ''),
                fileName: data.fileName ? String(data.fileName) : undefined,
                fileType: data.fileType ? String(data.fileType) : undefined,
                fileSize: data.fileSize ? Number(data.fileSize) : undefined,
                hasFile: Boolean(data.hasFile),
                createdAt: String(data.createdAt || todayIso()),
              };
            })
            .sort((a, b) => b.id - a.id);
          setRawResources(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'resources')
      )
    );

    // 10. Notifications
    unsubs.push(
      onSnapshot(
        query(collection(db, 'notifications'), where('ownerUid', '==', myUid), limit(100)),
        (snap) => {
          const list: StoredNotif[] = snap.docs
            .map((d) => {
              const data = d.data();
              return {
                docId: d.id,
                id: Number(data.id),
                userId: Number(data.userId),
                category: String(data.category),
                title: String(data.title),
                message: String(data.message),
                linkView: String(data.linkView),
                read: Boolean(data.read),
                createdAt: String(data.createdAt || todayIso()),
              };
            })
            .sort((a, b) => b.id - a.id);
          setRawNotifs(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
      )
    );

    // 11. Reports
    const reportsQ = isAdmin
      ? query(collection(db, 'reports'), limit(100))
      : query(collection(db, 'reports'), where('reporterUid', '==', myUid), limit(50));
    unsubs.push(
      onSnapshot(
        reportsQ,
        (snap) => {
          const list: StoredReport[] = snap.docs
            .map((d) => {
              const data = d.data();
              return {
                docId: d.id,
                id: Number(data.id),
                reporterId: Number(data.reporterId),
                reporterName: String(data.reporterName),
                reportedUserId: Number(data.reportedUserId),
                reportedUserName: String(data.reportedUserName),
                reason: String(data.reason),
                details: String(data.details || ''),
                status: String(data.status),
                adminNote: data.adminNote ? String(data.adminNote) : undefined,
                createdAt: String(data.createdAt || todayIso()),
              };
            })
            .sort((a, b) => b.id - a.id);
          setRawReports(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'reports')
      )
    );

    // 12. Support Tickets
    const ticketsQ = isAdmin
      ? query(collection(db, 'tickets'), limit(100))
      : query(collection(db, 'tickets'), where('userUid', '==', myUid), limit(50));
    unsubs.push(
      onSnapshot(
        ticketsQ,
        (snap) => {
          const list: StoredTicket[] = snap.docs
            .map((d) => {
              const data = d.data();
              return {
                docId: d.id,
                id: Number(data.id),
                userId: Number(data.userId),
                userName: String(data.userName),
                userEmail: String(data.userEmail || ''),
                category: String(data.category),
                subject: String(data.subject),
                message: String(data.message),
                status: String(data.status),
                adminReply: data.adminReply ? String(data.adminReply) : undefined,
                repliedAt: data.repliedAt ? String(data.repliedAt) : undefined,
                createdAt: String(data.createdAt || todayIso()),
              };
            })
            .sort((a, b) => b.id - a.id);
          setRawTickets(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'tickets')
      )
    );

    return () => {
      unsubs.forEach((fn) => fn());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, myUid, Boolean(myProfile), isAdmin]);

  // Real-time WebSocket connection for WebRTC calling & strict live presence
  useEffect(() => {
    if (!authReady || !fbUser || !myProfile) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setWsConnected(false);
      setOnlineUserIds([]);
      return;
    }

    let cancelled = false;
    const connect = async () => {
      if (cancelled) return;
      try {
        const idToken = await fbUser.getIdToken();
        const resp = await fetch('/api/ws-ticket', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${idToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ name: myProfile.name }),
        });
        if (!resp.ok || cancelled) throw new Error('ws-ticket failed');
        const { ticket } = (await resp.json()) as { ticket: string };
        if (cancelled) return;

        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const ws = new WebSocket(`${protocol}//${window.location.host}/ws?ticket=${encodeURIComponent(ticket)}`);
        wsRef.current = ws;

        ws.onopen = () => {
          if (!cancelled) setWsConnected(true);
        };

        ws.onmessage = (evt) => {
          try {
            const data = JSON.parse(String(evt.data)) as {
              event: string;
              payload: Record<string, unknown>;
              at: number;
            };
            if (!data?.event) return;

            if (data.event === 'presence:update' || data.event === 'connected') {
              const ids = Array.isArray(data.payload?.onlineUserIds)
                ? (data.payload.onlineUserIds as number[])
                : [];
              setOnlineUserIds(ids);
              return;
            }

            if (data.event.startsWith('call:') || data.event === 'chat:typing') {
              const sig: CallSignalEvent = {
                event: data.event,
                payload: data.payload as CallSignalEvent['payload'],
                at: data.at,
              };
              const fromId = sig.payload.fromUserId;
              const fromName = sig.payload.fromName || 'Member';
              if (sig.event === 'call:ring' && fromId) {
                setActiveCall((currentActive) => {
                  if (currentActive) {
                    ws.send(
                      JSON.stringify({
                        event: 'call:reject',
                        targetUserId: fromId,
                        payload: { reason: 'busy' },
                      })
                    );
                    return currentActive;
                  }
                  setIncomingCall({
                    fromUserId: fromId,
                    fromName,
                    callType: sig.payload.callType === 'video' ? 'video' : 'audio',
                  });
                  return currentActive;
                });
              } else if (sig.event === 'call:end' && fromId) {
                setIncomingCall((inc) => (inc?.fromUserId === fromId ? null : inc));
              }
              signalListenersRef.current.forEach((fn) => fn(sig));
            }
          } catch {
            // Ignore malformed WS frames
          }
        };

        ws.onclose = () => {
          if (cancelled) return;
          setWsConnected(false);
          reconnectTimerRef.current = window.setTimeout(() => {
            void connect();
          }, 3000);
        };
      } catch {
        if (!cancelled) {
          setWsConnected(false);
          reconnectTimerRef.current = window.setTimeout(() => {
            void connect();
          }, 4500);
        }
      }
    };

    void connect();
    return () => {
      cancelled = true;
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setWsConnected(false);
    };
  }, [authReady, fbUser, myProfile?.name]);

  const onlineSet = useMemo(() => new Set(onlineUserIds), [onlineUserIds]);

  const currentUser = useMemo<PublicUser | null>(() => {
    if (!myProfile) return null;
    return composePublicUser(myProfile, myPrivate, rawReviews, onlineSet, isAdmin);
  }, [myProfile, myPrivate, rawReviews, onlineSet, isAdmin]);

  const usersWithPresence = useMemo<PublicUser[]>(() => {
    return rawUsers.map((p) => {
      const isMe = p.uid === myUid;
      return composePublicUser(p, isMe ? myPrivate : null, rawReviews, onlineSet, isMe && isAdmin);
    });
  }, [rawUsers, myUid, myPrivate, rawReviews, onlineSet, isAdmin]);

  const uidByAppId = useMemo(() => {
    const map = new Map<number, string>();
    rawUsers.forEach((u) => map.set(u.appId, u.uid));
    if (myProfile) map.set(myProfile.appId, myProfile.uid);
    return map;
  }, [rawUsers, myProfile]);

  const profileByAppId = useMemo(() => {
    const map = new Map<number, UserDocData>();
    rawUsers.forEach((u) => map.set(u.appId, u));
    if (myProfile) map.set(myProfile.appId, myProfile);
    return map;
  }, [rawUsers, myProfile]);

  // Signals & Calling
  const sendSignal = useCallback(
    (targetUserId: number, event: string, payload: Record<string, unknown> = {}): boolean => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ event, targetUserId, payload }));
        return true;
      }
      return false;
    },
    []
  );

  const subscribeSignals = useCallback((listener: SignalListener) => {
    signalListenersRef.current.add(listener);
    return () => {
      signalListenersRef.current.delete(listener);
    };
  }, []);

  const startCall = useCallback((partnerId: number, partnerName: string, callType: 'audio' | 'video') => {
    if (!partnerId) return;
    setIncomingCall(null);
    setActiveCall({ partnerId, partnerName, callType, isInitiator: true });
  }, []);

  const acceptIncomingCall = useCallback(() => {
    setIncomingCall((inc) => {
      if (!inc) return null;
      setActiveCall({
        partnerId: inc.fromUserId,
        partnerName: inc.fromName,
        callType: inc.callType,
        isInitiator: false,
      });
      return null;
    });
  }, []);

  const declineIncomingCall = useCallback(() => {
    setIncomingCall((inc) => {
      if (inc) sendSignal(inc.fromUserId, 'call:reject', { reason: 'declined' });
      return null;
    });
  }, [sendSignal]);

  const openRatingPrompt = useCallback((prompt: RatingPromptState) => setRatingPrompt(prompt), []);
  const dismissRatingPrompt = useCallback(() => setRatingPrompt(null), []);

  const endCall = useCallback((didConnect = false) => {
    setActiveCall((prevCall) => {
      if (prevCall && didConnect) {
        setRatingPrompt((cur) =>
          cur ?? {
            targetUserId: prevCall.partnerId,
            targetName: prevCall.partnerName,
            sessionId: null,
            contextLabel: prevCall.callType === 'video' ? 'your live video call' : 'your live audio call',
          }
        );
      }
      return null;
    });
  }, []);

  // Helper to send notification
  const pushNotification = useCallback(
    async (ownerUid: string, ownerAppId: number, category: string, title: string, message: string, linkView: string) => {
      if (!myUid) return;
      const id = newNumericId();
      const docId = `n_${id}`;
      try {
        await setDoc(doc(db, 'notifications', docId), {
          id,
          ownerUid,
          fromUid: myUid,
          userId: ownerAppId,
          category: category.slice(0, 40),
          title: title.slice(0, 120),
          message: message.slice(0, 500),
          linkView: linkView.slice(0, 120),
          read: false,
          createdAt: todayIso(),
          serverCreatedAt: serverTimestamp(),
        });
      } catch {
        // Non-blocking notification failure
      }
    },
    [myUid]
  );

  // Auth actions
  const login = useCallback(
    async (email: string, password: string) => {
      try {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        await ensureUserDocuments(cred.user);
        addToast(`Welcome back, ${cred.user.displayName || email.trim()}`, 'success');
      } catch (err) {
        throw new Error(formatFirebaseAuthError(err));
      }
    },
    [addToast]
  );

  const loginWithGoogle = useCallback(async () => {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      await ensureUserDocuments(cred.user);
      addToast(`Welcome, ${cred.user.displayName || 'Member'}!`, 'success');
    } catch (err) {
      throw new Error(formatFirebaseAuthError(err));
    }
  }, [addToast]);

  const register = useCallback(
    async (name: string, email: string, password: string) => {
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        const trimmedName = name.trim();
        await fbUpdateProfile(cred.user, { displayName: trimmedName });
        await ensureUserDocuments(cred.user, trimmedName);
        try {
          await sendEmailVerification(cred.user);
        } catch {
          // Optional verification mail
        }
        addToast('Account created permanently! Add your skills to get matched.', 'success');
      } catch (err) {
        throw new Error(formatFirebaseAuthError(err));
      }
    },
    [addToast]
  );

  const sendPasswordReset = useCallback(async (email: string) => {
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (err) {
      throw new Error(formatFirebaseAuthError(err));
    }
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
    clearWorkspace();
    addToast('Signed out');
  }, [addToast, clearWorkspace]);

  // Profile & Preferences
  const updateProfile = useCallback(
    async (payload: { name: string; bio: string; days: string[]; timeSlots: string[] }) => {
      if (!myUid) return;
      const safeName = payload.name.trim().slice(0, 100);
      if (safeName.length < 2) throw new Error('Name must be at least 2 characters.');
      try {
        await updateDoc(doc(db, 'users', myUid), {
          name: safeName,
          bio: payload.bio.trim().slice(0, 1000),
          days: payload.days.slice(0, 7),
          timeSlots: payload.timeSlots.slice(0, 10),
          updatedAt: serverTimestamp(),
        });
        if (auth.currentUser) {
          await fbUpdateProfile(auth.currentUser, { displayName: safeName }).catch(() => {});
        }
        addToast('Profile saved permanently', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${myUid}`);
      }
    },
    [myUid, addToast]
  );

  const updateAvailabilityStatus = useCallback(
    async (status: AvailabilityStatus) => {
      if (!myUid) return;
      try {
        await updateDoc(doc(db, 'users', myUid), {
          availabilityStatus: status,
          updatedAt: serverTimestamp(),
        });
        addToast(`Status updated to ${status}`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${myUid}`);
      }
    },
    [myUid, addToast]
  );

  const requestVerificationCode = useCallback(async () => {
    if (!auth.currentUser) throw new Error('Please sign in first.');
    try {
      await sendEmailVerification(auth.currentUser);
      return 'EMAIL_SENT';
    } catch (err) {
      throw new Error(formatFirebaseAuthError(err));
    }
  }, []);

  const verifyEmailCode = useCallback(
    async (_code: string) => {
      if (!auth.currentUser || !myUid) throw new Error('Please sign in first.');
      await auth.currentUser.reload();
      if (!auth.currentUser.emailVerified) {
        throw new Error('Please click the verification link sent to your email inbox first, then try again.');
      }
      await updateDoc(doc(db, 'users', myUid), {
        emailVerified: true,
        updatedAt: serverTimestamp(),
      });
      addToast('Email address verified!', 'success');
    },
    [myUid, addToast]
  );

  const updatePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      if (!auth.currentUser || !auth.currentUser.email) {
        throw new Error('Password changes apply to email/password accounts.');
      }
      try {
        const cred = EmailAuthProvider.credential(auth.currentUser.email, currentPassword);
        await reauthenticateWithCredential(auth.currentUser, cred);
        await fbUpdatePassword(auth.currentUser, newPassword);
        addToast('Password updated successfully', 'success');
      } catch (err) {
        throw new Error(formatFirebaseAuthError(err));
      }
    },
    [addToast]
  );

  const updatePrivacy = useCallback(
    async (privacy: PrivacyPrefs) => {
      if (!myUid) return;
      try {
        await updateDoc(doc(db, 'users', myUid), {
          privacy: {
            showBio: Boolean(privacy.showBio),
            showAvailability: Boolean(privacy.showAvailability),
            showReviews: Boolean(privacy.showReviews),
            showOnlineStatus: Boolean(privacy.showOnlineStatus),
          },
          updatedAt: serverTimestamp(),
        });
        addToast('Privacy preferences updated', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${myUid}`);
      }
    },
    [myUid, addToast]
  );

  const updateNotificationPrefs = useCallback(
    async (prefs: NotificationPrefs) => {
      if (!myUid) return;
      try {
        await updateDoc(doc(db, 'users', myUid, 'private', 'account'), {
          notificationPrefs: {
            sessionRequests: Boolean(prefs.sessionRequests),
            sessionUpdates: Boolean(prefs.sessionUpdates),
            messages: Boolean(prefs.messages),
            approachingReminders: Boolean(prefs.approachingReminders),
            credits: Boolean(prefs.credits),
            reviews: Boolean(prefs.reviews),
          },
          updatedAt: serverTimestamp(),
        });
        addToast('Notification preferences saved', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${myUid}/private/account`);
      }
    },
    [myUid, addToast]
  );

  // Skills
  const addSkill = useCallback(
    async (payload: { type: 'teach' | 'learn'; name: string; level: SkillLevel; category: string }) => {
      if (!myUid || !myProfile) return;
      const trimmed = payload.name.trim().slice(0, 60);
      if (!trimmed) throw new Error('Skill name is required.');
      const list = [...(myProfile[payload.type] || [])];
      if (list.some((s) => s.name.toLowerCase() === trimmed.toLowerCase())) {
        throw new Error(`"${trimmed}" is already in your ${payload.type} list.`);
      }
      if (list.length >= 30) throw new Error('Maximum of 30 skills per list.');
      const next: Skill[] = [...list, { name: trimmed, level: payload.level, category: payload.category }];
      try {
        await updateDoc(doc(db, 'users', myUid), {
          [payload.type]: next,
          updatedAt: serverTimestamp(),
        });
        addToast(`Added ${trimmed}`, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${myUid}`);
      }
    },
    [myUid, myProfile, addToast]
  );

  const removeSkill = useCallback(
    async (type: 'teach' | 'learn', name: string) => {
      if (!myUid || !myProfile) return;
      const next = (myProfile[type] || []).filter((s) => s.name !== name);
      try {
        await updateDoc(doc(db, 'users', myUid), {
          [type]: next,
          updatedAt: serverTimestamp(),
        });
        addToast(`Removed ${name}`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${myUid}`);
      }
    },
    [myUid, myProfile, addToast]
  );

  // Members & Matching
  const allMembers = useMemo<PublicUser[]>(() => {
    if (!currentUser) return [];
    const blocked = new Set(currentUser.blockedUserIds);
    return usersWithPresence.filter(
      (u) => u.id !== currentUser.id && u.active && !blocked.has(u.id)
    );
  }, [usersWithPresence, currentUser]);

  const matches = useMemo<SkillMatch[]>(() => {
    if (!currentUser) return [];
    return allMembers
      .map((u) => {
        const a = currentUser.learn
          .map((l) => ({
            l,
            t: u.teach.find((s) => s.name.toLowerCase() === l.name.toLowerCase()),
          }))
          .find((x) => x.t);
        const b = currentUser.teach
          .map((t) => ({
            t,
            l: u.learn.find((s) => s.name.toLowerCase() === t.name.toLowerCase()),
          }))
          .find((x) => x.l);
        const lvl =
          (a && a.t && LEVEL_RANK[a.t.level] >= LEVEL_RANK[a.l.level]) ||
          (b && b.l && LEVEL_RANK[b.t.level] >= LEVEL_RANK[b.l.level]);
        const sharedDays = u.days.filter((d) => currentUser.days.includes(d));
        const sharedSlots = u.timeSlots.filter((s) => currentUser.timeSlots.includes(s));
        const score = Math.min(
          100,
          (a ? 40 : 0) + (b ? 35 : 0) + (lvl ? 10 : 0) + (sharedDays.length ? (sharedSlots.length ? 15 : 10) : 0)
        );
        return {
          ...u,
          score,
          mutual: Boolean(a && b),
          theyTeach: a?.t?.name || u.teach[0]?.name || null,
          theyWant: b?.t?.name || null,
          sharedDays,
        };
      })
      .sort((x, y) => {
        if (x.mutual !== y.mutual) return x.mutual ? -1 : 1;
        if (y.score !== x.score) return y.score - x.score;
        const xOnline = x.availabilityStatus === 'online' ? 1 : 0;
        const yOnline = y.availabilityStatus === 'online' ? 1 : 0;
        if (yOnline !== xOnline) return yOnline - xOnline;
        return y.rating - x.rating;
      });
  }, [allMembers, currentUser]);

  // Sessions
  const sessions = useMemo<EnrichedSession[]>(() => {
    if (!currentUser) return [];
    return rawSessions
      .map((s) => {
        const role: 'teach' | 'learn' = s.teacherId === currentUser.id ? 'teach' : 'learn';
        const partnerId = role === 'teach' ? s.learnerId : s.teacherId;
        const partner = usersWithPresence.find((u) => u.id === partnerId) || currentUser;
        const reviewed = partner.reviews.some((r) => r.session === s.id && r.from === currentUser.id);
        return {
          ...s,
          role,
          partner,
          canAct: s.status === 'pending' && s.by !== currentUser.id,
          reviewed,
        };
      })
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [rawSessions, currentUser, usersWithPresence]);

  const requestSession = useCallback(
    async (payload: {
      partnerId: number;
      skill: string;
      date: string;
      time: string;
      notes: string;
      exchangeMode: 'mutual' | 'credit';
    }) => {
      if (!myUid || !myProfile) return;
      const partnerUid = uidByAppId.get(payload.partnerId);
      const partner = profileByAppId.get(payload.partnerId);
      if (!partnerUid || !partner) throw new Error('Selected member was not found.');
      if (payload.exchangeMode === 'credit' && myProfile.credits < 1) {
        throw new Error('Insufficient credits for a credit-based session.');
      }
      const id = newNumericId();
      const docId = `s_${id}`;
      try {
        await setDoc(doc(db, 'sessions', docId), {
          id,
          teacherUid: partnerUid,
          learnerUid: myUid,
          participantUids: [partnerUid, myUid],
          teacherId: partner.appId,
          learnerId: myProfile.appId,
          skill: payload.skill.trim().slice(0, 120),
          date: payload.date.slice(0, 10),
          time: payload.time.slice(0, 20),
          durationMins: 60,
          notes: payload.notes.trim().slice(0, 1000),
          exchangeMode: payload.exchangeMode,
          status: 'pending',
          byUid: myUid,
          by: myProfile.appId,
          createdAt: todayIso(),
          serverCreatedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        void pushNotification(
          partnerUid,
          partner.appId,
          'session_request',
          'New Session Request',
          `${myProfile.name} requested a ${payload.skill} session on ${payload.date}.`,
          '/sessions'
        );
        addToast('Session request sent', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `sessions/${docId}`);
      }
    },
    [myUid, myProfile, uidByAppId, profileByAppId, pushNotification, addToast]
  );

  const updateSessionStatus = useCallback(
    async (id: number, status: SessionStatus) => {
      if (!myUid || !myProfile) return;
      const session = rawSessions.find((s) => s.id === id);
      if (!session) throw new Error('Session not found.');
      try {
        await updateDoc(doc(db, 'sessions', session.docId), {
          status,
          updatedAt: serverTimestamp(),
        });
        const partnerUid = session.teacherUid === myUid ? session.learnerUid : session.teacherUid;
        const partnerId = session.teacherUid === myUid ? session.learnerId : session.teacherId;
        const partner = profileByAppId.get(partnerId);
        void pushNotification(
          partnerUid,
          partnerId,
          'session_update',
          `Session ${status.charAt(0).toUpperCase() + status.slice(1)}`,
          `${myProfile.name} marked the ${session.skill} session as ${status}.`,
          '/sessions'
        );
        if (status === 'completed') {
          if (session.exchangeMode === 'credit') {
            const delta = session.teacherUid === myUid ? 1 : -1;
            const nextCredits = Math.max(0, myProfile.credits + delta);
            const txId = newNumericId();
            const batch = writeBatch(db);
            batch.update(doc(db, 'users', myUid), {
              credits: nextCredits,
              updatedAt: serverTimestamp(),
            });
            batch.set(doc(db, 'transactions', `tx_${txId}`), {
              id: txId,
              ownerUid: myUid,
              userId: myProfile.appId,
              type: delta > 0 ? 'earned' : 'spent',
              amount: delta,
              balanceAfter: nextCredits,
              skill: session.skill,
              partnerName: partner?.name || 'Member',
              sessionId: session.id,
              description: delta > 0 ? `Earned teaching ${session.skill}` : `Spent learning ${session.skill}`,
              createdAt: todayIso(),
              serverCreatedAt: serverTimestamp(),
            });
            await batch.commit();
          }
          setRatingPrompt({
            targetUserId: partnerId,
            targetName: partner?.name || 'Partner',
            sessionId: session.id,
            contextLabel: `your completed ${session.skill} session`,
          });
        }
        addToast('Session updated', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `sessions/${session.docId}`);
      }
    },
    [myUid, myProfile, rawSessions, profileByAppId, pushNotification, addToast]
  );

  const rescheduleSession = useCallback(
    async (id: number, date: string, time: string, note: string) => {
      if (!myUid || !myProfile) return;
      const session = rawSessions.find((s) => s.id === id);
      if (!session) throw new Error('Session not found.');
      try {
        await updateDoc(doc(db, 'sessions', session.docId), {
          date: date.slice(0, 10),
          time: time.slice(0, 20),
          notes: note.trim().slice(0, 1000),
          rescheduledFrom: `${session.date} ${session.time}`.slice(0, 100),
          status: 'pending',
          byUid: myUid,
          by: myProfile.appId,
          updatedAt: serverTimestamp(),
        });
        addToast('Session rescheduled', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `sessions/${session.docId}`);
      }
    },
    [myUid, myProfile, rawSessions, addToast]
  );

  const cancelSession = useCallback(
    async (id: number, reason: string) => {
      const session = rawSessions.find((s) => s.id === id);
      if (!session) throw new Error('Session not found.');
      try {
        await updateDoc(doc(db, 'sessions', session.docId), {
          status: 'cancelled',
          cancelReason: reason.trim().slice(0, 500),
          updatedAt: serverTimestamp(),
        });
        addToast('Session cancelled');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `sessions/${session.docId}`);
      }
    },
    [rawSessions, addToast]
  );

  // Reviews
  const addReview = useCallback(
    async (sessionId: number | null, stars: number, text: string, targetUserId?: number) => {
      if (!myUid || !myProfile) return;
      const clampedStars = Math.min(5, Math.max(1, Math.round(stars)));
      let resolvedTargetId = targetUserId ?? 0;
      if (!resolvedTargetId && sessionId) {
        const s = rawSessions.find((x) => x.id === sessionId);
        if (s) resolvedTargetId = s.teacherId === myProfile.appId ? s.learnerId : s.teacherId;
      }
      const targetUid = uidByAppId.get(resolvedTargetId);
      if (!targetUid) throw new Error('Member not found.');
      if (targetUid === myUid) throw new Error('You cannot rate yourself.');

      const docId = `rev_${myUid}_${targetUid}_${sessionId ?? 'direct'}`;
      const revRef = doc(db, 'reviews', docId);
      try {
        const snap = await getDoc(revRef);
        if (snap.exists()) {
          await updateDoc(revRef, {
            stars: clampedStars,
            text: text.trim().slice(0, 1000),
            createdAt: todayIso(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(revRef, {
            id: newNumericId(),
            toUid: targetUid,
            fromUid: myUid,
            to: resolvedTargetId,
            from: myProfile.appId,
            fromName: myProfile.name.slice(0, 100),
            session: sessionId ?? null,
            stars: clampedStars,
            text: text.trim().slice(0, 1000),
            createdAt: todayIso(),
            serverCreatedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        void pushNotification(
          targetUid,
          resolvedTargetId,
          'review',
          'New Feedback Received',
          `${myProfile.name} rated their experience with you (${clampedStars}/5 stars).`,
          '/profile'
        );
        addToast(`Rating saved (${clampedStars}/5 stars)`, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `reviews/${docId}`);
      }
    },
    [myUid, myProfile, rawSessions, uidByAppId, pushNotification, addToast]
  );

  // Contacts & Messaging
  const contacts = useMemo<PublicUser[]>(() => {
    if (!currentUser) return [];
    const ids = new Set<number>();
    rawSessions.forEach((s) => {
      if (s.teacherId === currentUser.id) ids.add(s.learnerId);
      if (s.learnerId === currentUser.id) ids.add(s.teacherId);
    });
    matches.filter((m) => m.mutual).forEach((m) => ids.add(m.id));
    rawMessages.forEach((m) => {
      const [a, b] = m.threadKey.split('-').map(Number);
      if (a === currentUser.id && b) ids.add(b);
      if (b === currentUser.id && a) ids.add(a);
    });
    const blocked = new Set(currentUser.blockedUserIds);
    return [...ids]
      .filter((id) => !blocked.has(id) && id !== currentUser.id)
      .map((id) => usersWithPresence.find((u) => u.id === id))
      .filter((u): u is PublicUser => Boolean(u && u.active));
  }, [currentUser, rawSessions, matches, rawMessages, usersWithPresence]);

  const getThread = useCallback(
    (partnerId: number): ChatMessage[] => {
      if (!currentUser) return [];
      const key = threadKeyFor(currentUser.id, partnerId);
      return rawMessages.filter((m) => m.threadKey === key);
    },
    [currentUser, rawMessages]
  );

  const sendMessage = useCallback(
    async (partnerId: number, text: string, resourceId: number | null = null) => {
      if (!myUid || !myProfile) return;
      const trimmed = text.trim();
      if (!trimmed) throw new Error('Message cannot be empty.');
      if (hasPersonalContact(trimmed)) {
        throw new Error('For your safety, please do not share phone numbers, emails, or external social handles in chat.');
      }
      const recipientUid = uidByAppId.get(partnerId);
      if (!recipientUid) throw new Error('Recipient not found.');
      const id = newNumericId();
      const docId = `m_${id}`;
      const key = threadKeyFor(myProfile.appId, partnerId);
      try {
        await setDoc(doc(db, 'messages', docId), {
          id,
          threadKey: key,
          senderUid: myUid,
          recipientUid,
          participantUids: [myUid, recipientUid],
          from: myProfile.appId,
          text: trimmed.slice(0, 2000),
          resourceId: resourceId ?? null,
          at: Date.now(),
          createdAt: serverTimestamp(),
        });
        void pushNotification(
          recipientUid,
          partnerId,
          'message',
          `Message from ${myProfile.name}`,
          trimmed.slice(0, 120),
          '/messages'
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `messages/${docId}`);
      }
    },
    [myUid, myProfile, uidByAppId, pushNotification]
  );

  // Goals
  const goals = useMemo<LearningGoal[]>(() => rawGoals, [rawGoals]);

  const addGoal = useCallback(
    async (payload: { skill: string; targetLevel: SkillLevel; targetSessions: number; deadline: string; notes: string }) => {
      if (!myUid || !myProfile) return;
      const id = newNumericId();
      const docId = `g_${id}`;
      try {
        await setDoc(doc(db, 'goals', docId), {
          id,
          ownerUid: myUid,
          userId: myProfile.appId,
          skill: payload.skill.trim().slice(0, 120),
          targetLevel: payload.targetLevel,
          targetSessions: Math.min(100, Math.max(1, Math.round(payload.targetSessions))),
          completedSessions: 0,
          deadline: payload.deadline.slice(0, 10),
          notes: payload.notes.trim().slice(0, 500),
          createdAt: todayIso(),
          serverCreatedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        addToast('Learning goal created', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `goals/${docId}`);
      }
    },
    [myUid, myProfile, addToast]
  );

  const updateGoal = useCallback(
    async (id: number, completedSessions: number) => {
      const g = rawGoals.find((x) => x.id === id);
      if (!g) return;
      try {
        await updateDoc(doc(db, 'goals', g.docId), {
          completedSessions: Math.min(100, Math.max(0, Math.round(completedSessions))),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `goals/${g.docId}`);
      }
    },
    [rawGoals]
  );

  const deleteGoal = useCallback(
    async (id: number) => {
      const g = rawGoals.find((x) => x.id === id);
      if (!g) return;
      try {
        await deleteDoc(doc(db, 'goals', g.docId));
        addToast('Goal deleted');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `goals/${g.docId}`);
      }
    },
    [rawGoals, addToast]
  );

  // Resources
  const resources = useMemo<LearningResource[]>(() => rawResources, [rawResources]);

  const addResource = useCallback(
    async (payload: {
      title: string;
      type: ResourceType;
      skill: string;
      sharedWithId: number | null;
      url?: string;
      content: string;
      file?: UploadedResourceFile | null;
    }) => {
      if (!myUid || !myProfile) return;
      const sharedUid = payload.sharedWithId ? uidByAppId.get(payload.sharedWithId) || null : null;
      const sharedName = payload.sharedWithId
        ? profileByAppId.get(payload.sharedWithId)?.name || 'Member'
        : 'Personal';
      const trimmedUrl = payload.url?.trim() || '';
      const safeUrl = trimmedUrl ? sanitizeHttpUrl(trimmedUrl) : null;
      if (trimmedUrl && !safeUrl) {
        throw new Error('Please enter a valid http:// or https:// URL.');
      }
      if (payload.type === 'link' && !safeUrl) {
        throw new Error('Please enter a valid http:// or https:// link URL.');
      }
      const file = payload.file ?? null;
      if (file) {
        if (file.size < 1 || file.size > MAX_RESOURCE_FILE_BYTES) {
          throw new Error('Uploaded file must be 500 KB or smaller.');
        }
        if (!file.dataBase64 || file.dataBase64.length > MAX_RESOURCE_BASE64_CHARS) {
          throw new Error('Uploaded file data exceeds the 500 KB limit.');
        }
      }
      const id = newNumericId();
      const docId = `res_${id}`;
      const visibleUids = sharedUid && sharedUid !== myUid ? [myUid, sharedUid] : [myUid];
      const safeFileName = file ? sanitizeFileName(file.name).slice(0, 200) : undefined;
      const safeFileType = file ? (file.type || 'application/octet-stream').slice(0, 120) : undefined;
      try {
        const resDocRef = doc(db, 'resources', docId);
        const baseDoc: Record<string, unknown> = {
          id,
          ownerUid: myUid,
          ownerId: myProfile.appId,
          ownerName: myProfile.name.slice(0, 100),
          sharedWithUid: sharedUid,
          sharedWithId: payload.sharedWithId ?? null,
          sharedWithName: sharedName.slice(0, 100),
          visibleUids,
          title: payload.title.trim().slice(0, 160),
          type: payload.type,
          skill: payload.skill.trim().slice(0, 120),
          url: safeUrl,
          content: payload.content.trim().slice(0, 4000),
          createdAt: todayIso(),
          serverCreatedAt: serverTimestamp(),
        };
        if (file && safeFileName && safeFileType) {
          baseDoc.fileName = safeFileName;
          baseDoc.fileType = safeFileType;
          baseDoc.fileSize = file.size;
          baseDoc.hasFile = true;
          const batch = writeBatch(db);
          batch.set(resDocRef, baseDoc);
          batch.set(doc(db, 'resources', docId, 'file', 'payload'), {
            ownerUid: myUid,
            fileName: safeFileName,
            fileType: safeFileType,
            fileSize: file.size,
            dataBase64: file.dataBase64,
            serverCreatedAt: serverTimestamp(),
          });
          await batch.commit();
        } else {
          await setDoc(resDocRef, baseDoc);
        }
        addToast(file ? 'Resource & file uploaded' : 'Resource saved', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `resources/${docId}`);
        throw new Error('Could not save resource. Please check your connection and try again.');
      }
    },
    [myUid, myProfile, uidByAppId, profileByAppId, addToast]
  );

  const downloadResourceFile = useCallback(
    async (id: number) => {
      const r = rawResources.find((x) => x.id === id);
      if (!r || !r.hasFile) {
        addToast('No file attached to this resource.', 'info');
        return;
      }
      try {
        const snap = await getDoc(doc(db, 'resources', r.docId, 'file', 'payload'));
        if (!snap.exists()) {
          addToast('File payload was not found.', 'danger');
          return;
        }
        const data = snap.data();
        const base64 = String(data.dataBase64 || '');
        if (!base64) {
          addToast('File data is empty or corrupted.', 'danger');
          return;
        }
        triggerBase64Download(
          base64,
          String(data.fileName || r.fileName || 'document'),
          String(data.fileType || r.fileType || 'application/octet-stream')
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `resources/${r.docId}/file/payload`);
        addToast('Could not download file. Please try again.', 'danger');
      }
    },
    [rawResources, addToast]
  );

  const deleteResource = useCallback(
    async (id: number) => {
      const r = rawResources.find((x) => x.id === id);
      if (!r) return;
      try {
        if (r.hasFile) {
          const batch = writeBatch(db);
          batch.delete(doc(db, 'resources', r.docId, 'file', 'payload'));
          batch.delete(doc(db, 'resources', r.docId));
          await batch.commit();
        } else {
          await deleteDoc(doc(db, 'resources', r.docId));
        }
        addToast('Resource removed');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `resources/${r.docId}`);
      }
    },
    [rawResources, addToast]
  );

  // Notifications & Safety
  const notifications = useMemo<NotificationItem[]>(() => rawNotifs, [rawNotifs]);

  const markNotificationRead = useCallback(
    async (id: number) => {
      const n = rawNotifs.find((x) => x.id === id);
      if (!n || n.read) return;
      try {
        await updateDoc(doc(db, 'notifications', n.docId), { read: true });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `notifications/${n.docId}`);
      }
    },
    [rawNotifs]
  );

  const markAllNotificationsRead = useCallback(async () => {
    const unread = rawNotifs.filter((n) => !n.read);
    if (!unread.length) return;
    try {
      const batch = writeBatch(db);
      unread.forEach((n) => batch.update(doc(db, 'notifications', n.docId), { read: true }));
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'notifications');
    }
  }, [rawNotifs]);

  const reportUser = useCallback(
    async (reportedUserId: number, reason: string, details: string) => {
      if (!myUid || !myProfile) return;
      const reportedUid = uidByAppId.get(reportedUserId);
      const reported = profileByAppId.get(reportedUserId);
      if (!reportedUid || !reported) throw new Error('Member not found.');
      const id = newNumericId();
      const docId = `rep_${id}`;
      try {
        await setDoc(doc(db, 'reports', docId), {
          id,
          reporterUid: myUid,
          reporterId: myProfile.appId,
          reporterName: myProfile.name.slice(0, 100),
          reportedUid,
          reportedUserId: reported.appId,
          reportedUserName: reported.name.slice(0, 100),
          reason: reason.trim().slice(0, 160),
          details: details.trim().slice(0, 1000),
          status: 'pending',
          createdAt: todayIso(),
          serverCreatedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        addToast('Report submitted for moderation review');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `reports/${docId}`);
      }
    },
    [myUid, myProfile, uidByAppId, profileByAppId, addToast]
  );

  const blockUser = useCallback(
    async (userId: number) => {
      if (!myUid || !myPrivate) return;
      const targetUid = uidByAppId.get(userId);
      const nextUids = targetUid
        ? Array.from(new Set([...myPrivate.blockedUids, targetUid])).slice(0, 100)
        : myPrivate.blockedUids;
      const nextIds = Array.from(new Set([...myPrivate.blockedUserIds, userId])).slice(0, 100);
      try {
        await updateDoc(doc(db, 'users', myUid, 'private', 'account'), {
          blockedUids: nextUids,
          blockedUserIds: nextIds,
          updatedAt: serverTimestamp(),
        });
        addToast('User blocked');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${myUid}/private/account`);
      }
    },
    [myUid, myPrivate, uidByAppId, addToast]
  );

  const unblockUser = useCallback(
    async (userId: number) => {
      if (!myUid || !myPrivate) return;
      const targetUid = uidByAppId.get(userId);
      const nextUids = targetUid
        ? myPrivate.blockedUids.filter((u) => u !== targetUid)
        : myPrivate.blockedUids;
      const nextIds = myPrivate.blockedUserIds.filter((i) => i !== userId);
      try {
        await updateDoc(doc(db, 'users', myUid, 'private', 'account'), {
          blockedUids: nextUids,
          blockedUserIds: nextIds,
          updatedAt: serverTimestamp(),
        });
        addToast('User unblocked');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${myUid}/private/account`);
      }
    },
    [myUid, myPrivate, uidByAppId, addToast]
  );

  const blockedUsers = useMemo(() => {
    if (!currentUser) return [];
    return currentUser.blockedUserIds
      .map((id) => usersWithPresence.find((u) => u.id === id))
      .filter((u): u is PublicUser => Boolean(u));
  }, [currentUser, usersWithPresence]);

  // Support & Admin
  const supportTickets = useMemo<SupportTicket[]>(() => {
    if (!currentUser) return [];
    return rawTickets.filter((t) => t.userId === currentUser.id);
  }, [rawTickets, currentUser]);

  const submitSupportTicket = useCallback(
    async (payload: { category: string; subject: string; message: string; guestName?: string; guestEmail?: string }) => {
      if (!myUid || !myProfile) {
        throw new Error('Please sign in first to submit a tracked support ticket.');
      }
      const id = newNumericId();
      const docId = `t_${id}`;
      try {
        await setDoc(doc(db, 'tickets', docId), {
          id,
          userUid: myUid,
          userId: myProfile.appId,
          userName: myProfile.name.slice(0, 100),
          userEmail: (myPrivate?.email || '').slice(0, 160),
          category: payload.category.trim().slice(0, 60),
          subject: payload.subject.trim().slice(0, 160),
          message: payload.message.trim().slice(0, 2000),
          status: 'open',
          createdAt: todayIso(),
          serverCreatedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        addToast('Support request submitted', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `tickets/${docId}`);
      }
    },
    [myUid, myProfile, myPrivate, addToast]
  );

  const adminUsers = useMemo(() => {
    if (!isAdmin) return [];
    return usersWithPresence.filter((u) => u.id !== currentUser?.id);
  }, [isAdmin, usersWithPresence, currentUser]);

  const adminReports = useMemo<UserReport[]>(() => (isAdmin ? rawReports : []), [isAdmin, rawReports]);
  const adminTickets = useMemo<SupportTicket[]>(() => (isAdmin ? rawTickets : []), [isAdmin, rawTickets]);

  const adminToggleUser = useCallback(
    async (id: number) => {
      const uid = uidByAppId.get(id);
      const profile = profileByAppId.get(id);
      if (!uid || !profile) return;
      try {
        await updateDoc(doc(db, 'users', uid), {
          active: !profile.active,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
      }
    },
    [uidByAppId, profileByAppId]
  );

  const adminToggleVerified = useCallback(
    async (id: number) => {
      const uid = uidByAppId.get(id);
      const profile = profileByAppId.get(id);
      if (!uid || !profile) return;
      try {
        await updateDoc(doc(db, 'users', uid), {
          emailVerified: !profile.emailVerified,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
      }
    },
    [uidByAppId, profileByAppId]
  );

  const adminResolveReport = useCallback(
    async (id: number, adminNote: string, deactivateAccount: boolean) => {
      const r = rawReports.find((x) => x.id === id);
      if (!r) return;
      try {
        await updateDoc(doc(db, 'reports', r.docId), {
          status: 'resolved',
          adminNote: adminNote.trim().slice(0, 1000),
          updatedAt: serverTimestamp(),
        });
        if (deactivateAccount) {
          const targetUid = uidByAppId.get(r.reportedUserId);
          if (targetUid) {
            await updateDoc(doc(db, 'users', targetUid), {
              active: false,
              updatedAt: serverTimestamp(),
            });
          }
        }
        addToast('Report resolved');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `reports/${r.docId}`);
      }
    },
    [rawReports, uidByAppId, addToast]
  );

  const adminRespondTicket = useCallback(
    async (id: number, status: string, adminReply: string) => {
      const t = rawTickets.find((x) => x.id === id);
      if (!t) return;
      try {
        await updateDoc(doc(db, 'tickets', t.docId), {
          status,
          adminReply: adminReply.trim().slice(0, 2000),
          repliedAt: todayIso(),
          updatedAt: serverTimestamp(),
        });
        addToast('Support reply sent', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `tickets/${t.docId}`);
      }
    },
    [rawTickets, addToast]
  );

  const retryLoad = useCallback(async () => {
    if (auth.currentUser) {
      setLoading(true);
      await hydrateAuthUser(auth.currentUser);
    } else {
      await getDocs(query(collection(db, 'platformReviews'), where('stars', '>=', 1), limit(1))).catch(() => {});
      setLoadError(null);
      setLoading(false);
    }
  }, [hydrateAuthUser]);

  const resetDemoData = useCallback(async () => {
    addToast('Sample seed reset is disabled — SkillSwap runs with real permanent cloud users only.', 'info');
  }, [addToast]);

  const value: SkillSwapContextValue = {
    loading,
    loadError,
    retryLoad,
    resetDemoData,
    currentUser,
    onlineUserIds,
    wsConnected,
    toasts,
    addToast,
    dismissToast,
    sendSignal,
    subscribeSignals,
    activeCall,
    incomingCall,
    startCall,
    acceptIncomingCall,
    declineIncomingCall,
    endCall,
    ratingPrompt,
    openRatingPrompt,
    dismissRatingPrompt,
    login,
    loginWithGoogle,
    register,
    sendPasswordReset,
    logout,
    updateProfile,
    updateAvailabilityStatus,
    requestVerificationCode,
    verifyEmailCode,
    updatePassword,
    updatePrivacy,
    updateNotificationPrefs,
    addSkill,
    removeSkill,
    allMembers,
    matches,
    sessions,
    requestSession,
    updateSessionStatus,
    rescheduleSession,
    cancelSession,
    addReview,
    contacts,
    getThread,
    sendMessage,
    transactions,
    goals,
    addGoal,
    updateGoal,
    deleteGoal,
    resources,
    addResource,
    downloadResourceFile,
    deleteResource,
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
    reportUser,
    blockUser,
    unblockUser,
    blockedUsers,
    supportTickets,
    submitSupportTicket,
    adminUsers,
    adminReports,
    adminTickets,
    adminToggleUser,
    adminToggleVerified,
    adminResolveReport,
    adminRespondTicket,
  };

  return <SkillSwapContext.Provider value={value}>{children}</SkillSwapContext.Provider>;
};

export function useSkillSwap(): SkillSwapContextValue {
  const ctx = useContext(SkillSwapContext);
  if (!ctx) throw new Error('useSkillSwap must be used inside SkillSwapProvider');
  return ctx;
}
