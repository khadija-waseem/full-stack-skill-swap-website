import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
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
  SkillLevel,
  SkillMatch,
  SupportTicket,
  ToastItem,
  UserReport,
} from '../types/skillswap';
import { apiRequest, setAuthToken } from '../utils/api';

const LEVEL_RANK: Record<SkillLevel, number> = { Beginner: 1, Intermediate: 2, Advanced: 3 };

export interface WorkspaceSnapshot {
  currentUser: PublicUser;
  users: PublicUser[];
  onlineUserIds: number[];
  sessions: SessionRecord[];
  messages: Record<string, ChatMessage[]>;
  transactions: CreditTransaction[];
  goals: LearningGoal[];
  resources: LearningResource[];
  notifications: NotificationItem[];
  tickets: SupportTicket[];
  reports: UserReport[];
}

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
  register: (name: string, email: string, password: string) => Promise<void>;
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
  }) => Promise<void>;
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

export const SkillSwapProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [snapshot, setSnapshot] = useState<WorkspaceSnapshot | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [wsConnected, setWsConnected] = useState(false);
  const [activeCall, setActiveCall] = useState<ActiveCallState | null>(null);
  const [incomingCall, setIncomingCall] = useState<IncomingCallState | null>(null);
  const [ratingPrompt, setRatingPrompt] = useState<RatingPromptState | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const signalListenersRef = useRef<Set<SignalListener>>(new Set());
  const reconnectTimerRef = useRef<number | null>(null);

  const addToast = useCallback((message: string, tone: ToastItem['tone'] = 'dark') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshSnapshot = useCallback(async () => {
    try {
      const next = await apiRequest<WorkspaceSnapshot>('/api/bootstrap');
      setSnapshot(next);
    } catch {
      // Ignore silent background refresh failures
    }
  }, []);

  const initSession = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiRequest<{ authenticated: boolean; snapshot: WorkspaceSnapshot | null }>(
        '/api/auth/me'
      );
      setSnapshot(res.authenticated ? res.snapshot : null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to connect to SkillSwap backend server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void initSession();
  }, [initSession]);

  const currentUserId = snapshot?.currentUser?.id ?? null;

  // Real-time WebSocket connection tied to authenticated session
  useEffect(() => {
    if (!currentUserId) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setWsConnected(false);
      return;
    }

    let cancelled = false;

    const connect = async () => {
      if (cancelled) return;
      try {
        const { ticket } = await apiRequest<{ ticket: string }>('/api/ws-ticket', { method: 'POST' });
        if (cancelled) return;
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${protocol}//${window.location.host}/ws?ticket=${encodeURIComponent(ticket)}`;
        const ws = new WebSocket(wsUrl);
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
              setSnapshot((prev) => (prev ? { ...prev, onlineUserIds: ids } : prev));
              return;
            }

            if (data.event === 'message:created') {
              const key = String(data.payload?.threadKey || '');
              const msg = data.payload?.message as ChatMessage | undefined;
              if (key && msg) {
                setSnapshot((prev) => {
                  if (!prev) return prev;
                  const existing = prev.messages[key] || [];
                  if (existing.some((m) => m.id === msg.id)) return prev;
                  return {
                    ...prev,
                    messages: {
                      ...prev.messages,
                      [key]: [...existing, msg],
                    },
                  };
                });
              }
              return;
            }

            if (data.event === 'notification:created') {
              const notif = data.payload?.notification as NotificationItem | undefined;
              if (notif) {
                setSnapshot((prev) => {
                  if (!prev) return prev;
                  if (prev.notifications.some((n) => n.id === notif.id)) return prev;
                  return { ...prev, notifications: [notif, ...prev.notifications] };
                });
                addToast(`${notif.title}: ${notif.message}`, 'info');
              }
              return;
            }

            if (data.event === 'session:updated') {
              const session = data.payload?.session as SessionRecord | undefined;
              if (session) {
                setSnapshot((prev) => {
                  if (!prev) return prev;
                  const old = prev.sessions.find((s) => s.id === session.id);
                  const exists = Boolean(old);
                  const nextSessions = exists
                    ? prev.sessions.map((s) => (s.id === session.id ? session : s))
                    : [...prev.sessions, session];

                  // Prompt the other participant automatically when a session transitions to completed
                  if (session.status === 'completed' && old?.status !== 'completed') {
                    const partnerId =
                      session.teacherId === prev.currentUser.id
                        ? session.learnerId
                        : session.teacherId;
                    const partner = prev.users.find((u) => u.id === partnerId);
                    const alreadyReviewed = partner?.reviews.some(
                      (r) => r.session === session.id && r.from === prev.currentUser.id
                    );
                    if (partner && !alreadyReviewed) {
                      setRatingPrompt((cur) =>
                        cur ?? {
                          targetUserId: partner.id,
                          targetName: partner.name,
                          sessionId: session.id,
                          contextLabel: `your completed ${session.skill} session`,
                        }
                      );
                    }
                  }

                  return { ...prev, sessions: nextSessions };
                });
              }
              return;
            }

            if (data.event === 'credit:updated') {
              const tx = data.payload?.transaction as CreditTransaction | undefined;
              const credits = Number(data.payload?.credits);
              if (tx) {
                setSnapshot((prev) => {
                  if (!prev) return prev;
                  const exists = prev.transactions.some((t) => t.id === tx.id);
                  return {
                    ...prev,
                    currentUser: {
                      ...prev.currentUser,
                      credits: Number.isFinite(credits) ? credits : prev.currentUser.credits,
                    },
                    transactions: exists ? prev.transactions : [tx, ...prev.transactions],
                  };
                });
              }
              return;
            }

            if (data.event === 'resource:created') {
              const resource = data.payload?.resource as LearningResource | undefined;
              if (resource) {
                setSnapshot((prev) => {
                  if (!prev) return prev;
                  if (prev.resources.some((r) => r.id === resource.id)) return prev;
                  return { ...prev, resources: [resource, ...prev.resources] };
                });
              }
              return;
            }

            if (data.event === 'resource:deleted') {
              const id = Number(data.payload?.id);
              setSnapshot((prev) =>
                prev ? { ...prev, resources: prev.resources.filter((r) => r.id !== id) } : prev
              );
              return;
            }

            if (data.event === 'admin:report') {
              const report = data.payload?.report as UserReport | undefined;
              if (report) {
                setSnapshot((prev) => {
                  if (!prev) return prev;
                  if (prev.reports.some((r) => r.id === report.id)) return prev;
                  return { ...prev, reports: [report, ...prev.reports] };
                });
                addToast(`New moderation report: ${report.reason}`, 'info');
              }
              return;
            }

            if (data.event === 'admin:ticket') {
              const ticket = data.payload?.ticket as SupportTicket | undefined;
              if (ticket) {
                setSnapshot((prev) => {
                  if (!prev) return prev;
                  if (prev.tickets.some((t) => t.id === ticket.id)) return prev;
                  return { ...prev, tickets: [ticket, ...prev.tickets] };
                });
                addToast(`New support ticket: ${ticket.subject}`, 'info');
              }
              return;
            }

            if (data.event === 'admin:reset_request') {
              const name = String(data.payload?.name || 'A member');
              addToast(`Password reset requested by ${name}. Open Admin → Resets to issue a code.`, 'info');
              return;
            }

            if (data.event === 'ticket:updated') {
              const ticket = data.payload?.ticket as SupportTicket | undefined;
              if (ticket) {
                setSnapshot((prev) =>
                  prev
                    ? {
                        ...prev,
                        tickets: prev.tickets.map((t) => (t.id === ticket.id ? ticket : t)),
                      }
                    : prev
                );
              }
              return;
            }

            if (
              data.event === 'user:updated' ||
              data.event === 'user:joined' ||
              data.event === 'review:created' ||
              data.event === 'workspace:reset'
            ) {
              void refreshSnapshot();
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
                    // Busy on another call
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
            // Ignore malformed WS messages
          }
        };

        ws.onclose = () => {
          if (cancelled) return;
          setWsConnected(false);
          reconnectTimerRef.current = window.setTimeout(() => {
            void connect();
          }, 2500);
        };
      } catch {
        if (!cancelled) {
          setWsConnected(false);
          reconnectTimerRef.current = window.setTimeout(() => {
            void connect();
          }, 4000);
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
  }, [currentUserId, addToast, refreshSnapshot]);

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

  const startCall = useCallback(
    (partnerId: number, partnerName: string, callType: 'audio' | 'video') => {
      if (!partnerId) return;
      setIncomingCall(null);
      setActiveCall({ partnerId, partnerName, callType, isInitiator: true });
    },
    []
  );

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
      if (inc) {
        sendSignal(inc.fromUserId, 'call:reject', { reason: 'declined' });
      }
      return null;
    });
  }, [sendSignal]);

  const openRatingPrompt = useCallback((prompt: RatingPromptState) => {
    setRatingPrompt(prompt);
  }, []);

  const dismissRatingPrompt = useCallback(() => {
    setRatingPrompt(null);
  }, []);

  const endCall = useCallback((didConnect = false) => {
    setActiveCall((prevCall) => {
      if (prevCall && didConnect) {
        setRatingPrompt((cur) =>
          cur ?? {
            targetUserId: prevCall.partnerId,
            targetName: prevCall.partnerName,
            sessionId: null,
            contextLabel:
              prevCall.callType === 'video' ? 'your live video call' : 'your live audio call',
          }
        );
      }
      return null;
    });
  }, []);

  const onlineUserIds = useMemo(() => snapshot?.onlineUserIds ?? [], [snapshot]);
  const onlineSet = useMemo(() => new Set(onlineUserIds), [onlineUserIds]);

  const applyLivePresence = useCallback(
    (user: PublicUser): PublicUser => {
      if (onlineSet.has(user.id)) {
        return {
          ...user,
          availabilityStatus: user.availabilityStatus === 'unavailable' ? 'unavailable' : 'online',
        };
      }
      return { ...user, availabilityStatus: 'offline' };
    },
    [onlineSet]
  );

  const currentUser = useMemo<PublicUser | null>(() => {
    if (!snapshot?.currentUser) return null;
    return applyLivePresence(snapshot.currentUser);
  }, [snapshot, applyLivePresence]);

  const usersWithPresence = useMemo<PublicUser[]>(() => {
    if (!snapshot) return [];
    return snapshot.users.map(applyLivePresence);
  }, [snapshot, applyLivePresence]);

  // Auth
  const login = useCallback(
    async (email: string, password: string) => {
      const res = await apiRequest<{ token: string; snapshot: WorkspaceSnapshot }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setAuthToken(res.token);
      setSnapshot(res.snapshot);
      addToast(`Welcome back, ${res.snapshot.currentUser.name}`, 'success');
    },
    [addToast]
  );

  const register = useCallback(
    async (name: string, email: string, password: string) => {
      const res = await apiRequest<{ token: string; snapshot: WorkspaceSnapshot }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name, email, password }),
      });
      setAuthToken(res.token);
      setSnapshot(res.snapshot);
      addToast('Account created! Add your skills to get matched.', 'success');
    },
    [addToast]
  );

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore logout network error
    }
    setAuthToken(null);
    setSnapshot(null);
    addToast('Signed out');
  }, [addToast]);

  const updateProfile = useCallback(
    async (payload: { name: string; bio: string; days: string[]; timeSlots: string[] }) => {
      const res = await apiRequest<{ user: PublicUser }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              currentUser: res.user,
              users: prev.users.map((u) => (u.id === res.user.id ? res.user : u)),
            }
          : prev
      );
      addToast('Profile saved', 'success');
    },
    [addToast]
  );

  const updateAvailabilityStatus = useCallback(
    async (status: AvailabilityStatus) => {
      await apiRequest('/api/profile/status', {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              currentUser: { ...prev.currentUser, availabilityStatus: status },
              users: prev.users.map((u) =>
                u.id === prev.currentUser.id ? { ...u, availabilityStatus: status } : u
              ),
            }
          : prev
      );
      addToast(`Status updated to ${status}`);
    },
    [addToast]
  );

  const requestVerificationCode = useCallback(async () => {
    const res = await apiRequest<{ code: string }>('/api/profile/verification-code', {
      method: 'POST',
    });
    return res.code;
  }, []);

  const verifyEmailCode = useCallback(
    async (code: string) => {
      await apiRequest('/api/profile/verify-email', {
        method: 'POST',
        body: JSON.stringify({ code }),
      });
      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              currentUser: { ...prev.currentUser, emailVerified: true },
              users: prev.users.map((u) =>
                u.id === prev.currentUser.id ? { ...u, emailVerified: true } : u
              ),
            }
          : prev
      );
      addToast('Email address verified!', 'success');
    },
    [addToast]
  );

  const updatePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      await apiRequest('/api/profile/password', {
        method: 'PATCH',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      addToast('Password updated successfully', 'success');
    },
    [addToast]
  );

  const updatePrivacy = useCallback(
    async (privacy: PrivacyPrefs) => {
      const res = await apiRequest<{ privacy: PrivacyPrefs }>('/api/profile/privacy', {
        method: 'PATCH',
        body: JSON.stringify(privacy),
      });
      setSnapshot((prev) =>
        prev ? { ...prev, currentUser: { ...prev.currentUser, privacy: res.privacy } } : prev
      );
      addToast('Privacy preferences updated', 'success');
    },
    [addToast]
  );

  const updateNotificationPrefs = useCallback(
    async (prefs: NotificationPrefs) => {
      const res = await apiRequest<{ notificationPrefs: NotificationPrefs }>('/api/profile/notifications', {
        method: 'PATCH',
        body: JSON.stringify(prefs),
      });
      setSnapshot((prev) =>
        prev
          ? { ...prev, currentUser: { ...prev.currentUser, notificationPrefs: res.notificationPrefs } }
          : prev
      );
      addToast('Notification preferences saved', 'success');
    },
    [addToast]
  );

  // Skills
  const addSkill = useCallback(
    async (payload: { type: 'teach' | 'learn'; name: string; level: SkillLevel; category: string }) => {
      const res = await apiRequest<{ type: 'teach' | 'learn'; skills: PublicUser['teach'] }>('/api/skills', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              currentUser: { ...prev.currentUser, [res.type]: res.skills },
              users: prev.users.map((u) =>
                u.id === prev.currentUser.id ? { ...u, [res.type]: res.skills } : u
              ),
            }
          : prev
      );
      addToast(`Added ${payload.name.trim()}`, 'success');
    },
    [addToast]
  );

  const removeSkill = useCallback(
    async (type: 'teach' | 'learn', name: string) => {
      const res = await apiRequest<{ type: 'teach' | 'learn'; skills: PublicUser['teach'] }>(
        `/api/skills/${encodeURIComponent(type)}/${encodeURIComponent(name)}`,
        { method: 'DELETE' }
      );
      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              currentUser: { ...prev.currentUser, [res.type]: res.skills },
              users: prev.users.map((u) =>
                u.id === prev.currentUser.id ? { ...u, [res.type]: res.skills } : u
              ),
            }
          : prev
      );
      addToast(`Removed ${name}`);
    },
    [addToast]
  );

  const allMembers = useMemo<PublicUser[]>(() => {
    if (!currentUser) return [];
    const blocked = new Set(currentUser.blockedUserIds);
    return usersWithPresence.filter(
      (u) =>
        u.id !== currentUser.id &&
        u.active &&
        !blocked.has(u.id) &&
        !u.blockedUserIds.includes(currentUser.id)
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

  const sessions = useMemo<EnrichedSession[]>(() => {
    if (!snapshot || !currentUser) return [];
    return snapshot.sessions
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
  }, [snapshot, currentUser, usersWithPresence]);

  const requestSession = useCallback(
    async (payload: {
      partnerId: number;
      skill: string;
      date: string;
      time: string;
      notes: string;
      exchangeMode: 'mutual' | 'credit';
    }) => {
      const res = await apiRequest<{ session: SessionRecord }>('/api/sessions', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setSnapshot((prev) => {
        if (!prev) return prev;
        if (prev.sessions.some((s) => s.id === res.session.id)) return prev;
        return { ...prev, sessions: [...prev.sessions, res.session] };
      });
      addToast('Session request sent', 'success');
    },
    [addToast]
  );

  const updateSessionStatus = useCallback(
    async (id: number, status: SessionStatus) => {
      const res = await apiRequest<{ session: SessionRecord }>(`/api/sessions/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setSnapshot((prev) => {
        if (!prev) return prev;
        const updatedSessions = prev.sessions.map((s) => (s.id === id ? res.session : s));
        if (status === 'completed') {
          const partnerId =
            res.session.teacherId === prev.currentUser.id
              ? res.session.learnerId
              : res.session.teacherId;
          const partner = prev.users.find((u) => u.id === partnerId);
          const alreadyReviewed = partner?.reviews.some(
            (r) => r.session === res.session.id && r.from === prev.currentUser.id
          );
          if (partner && !alreadyReviewed) {
            setRatingPrompt({
              targetUserId: partner.id,
              targetName: partner.name,
              sessionId: res.session.id,
              contextLabel: `your completed ${res.session.skill} session`,
            });
          }
        }
        return { ...prev, sessions: updatedSessions };
      });
      if (status === 'completed') {
        void refreshSnapshot();
      }
      addToast('Session updated', 'success');
    },
    [addToast, refreshSnapshot]
  );

  const rescheduleSession = useCallback(
    async (id: number, date: string, time: string, note: string) => {
      const res = await apiRequest<{ session: SessionRecord }>(`/api/sessions/${id}/reschedule`, {
        method: 'PATCH',
        body: JSON.stringify({ date, time, note }),
      });
      setSnapshot((prev) =>
        prev
          ? { ...prev, sessions: prev.sessions.map((s) => (s.id === id ? res.session : s)) }
          : prev
      );
      addToast('Session rescheduled', 'success');
    },
    [addToast]
  );

  const cancelSession = useCallback(
    async (id: number, reason: string) => {
      const res = await apiRequest<{ session: SessionRecord }>(`/api/sessions/${id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
      setSnapshot((prev) =>
        prev
          ? { ...prev, sessions: prev.sessions.map((s) => (s.id === id ? res.session : s)) }
          : prev
      );
      addToast('Session cancelled');
    },
    [addToast]
  );

  const addReview = useCallback(
    async (sessionId: number | null, stars: number, text: string, targetUserId?: number) => {
      await apiRequest<{ review: ReviewItem }>('/api/reviews', {
        method: 'POST',
        body: JSON.stringify({ sessionId, stars, text, targetUserId }),
      });
      await refreshSnapshot();
      addToast('Rating saved', 'success');
    },
    [addToast, refreshSnapshot]
  );

  const contacts = useMemo<PublicUser[]>(() => {
    if (!snapshot || !currentUser) return [];
    const ids = new Set<number>();
    snapshot.sessions.forEach((s) => {
      if (s.teacherId === currentUser.id) ids.add(s.learnerId);
      if (s.learnerId === currentUser.id) ids.add(s.teacherId);
    });
    matches.filter((m) => m.mutual).forEach((m) => ids.add(m.id));
    Object.keys(snapshot.messages).forEach((key) => {
      const [a, b] = key.split('-').map(Number);
      if (a === currentUser.id && b) ids.add(b);
      if (b === currentUser.id && a) ids.add(a);
    });
    const blocked = new Set(currentUser.blockedUserIds);
    return [...ids]
      .filter((id) => !blocked.has(id) && id !== currentUser.id)
      .map((id) => usersWithPresence.find((u) => u.id === id))
      .filter((u): u is PublicUser => Boolean(u && u.active));
  }, [snapshot, currentUser, matches, usersWithPresence]);

  const getThread = useCallback(
    (partnerId: number): ChatMessage[] => {
      if (!snapshot || !currentUser) return [];
      const key = [currentUser.id, partnerId].sort((a, b) => a - b).join('-');
      return snapshot.messages[key] || [];
    },
    [snapshot, currentUser]
  );

  const sendMessage = useCallback(
    async (partnerId: number, text: string, resourceId: number | null = null) => {
      const res = await apiRequest<{ threadKey: string; message: ChatMessage }>('/api/messages', {
        method: 'POST',
        body: JSON.stringify({ partnerId, text, resourceId }),
      });
      setSnapshot((prev) => {
        if (!prev) return prev;
        const existing = prev.messages[res.threadKey] || [];
        if (existing.some((m) => m.id === res.message.id)) return prev;
        return {
          ...prev,
          messages: {
            ...prev.messages,
            [res.threadKey]: [...existing, res.message],
          },
        };
      });
    },
    []
  );

  // Credits, Goals, Resources
  const transactions = useMemo(() => snapshot?.transactions ?? [], [snapshot]);
  const goals = useMemo(() => snapshot?.goals ?? [], [snapshot]);

  const addGoal = useCallback(
    async (payload: { skill: string; targetLevel: SkillLevel; targetSessions: number; deadline: string; notes: string }) => {
      const res = await apiRequest<{ goal: LearningGoal }>('/api/goals', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setSnapshot((prev) => (prev ? { ...prev, goals: [res.goal, ...prev.goals] } : prev));
      addToast('Learning goal created', 'success');
    },
    [addToast]
  );

  const updateGoal = useCallback(async (id: number, completedSessions: number) => {
    const res = await apiRequest<{ goal: LearningGoal }>(`/api/goals/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ completedSessions }),
    });
    setSnapshot((prev) =>
      prev ? { ...prev, goals: prev.goals.map((g) => (g.id === id ? res.goal : g)) } : prev
    );
  }, []);

  const deleteGoal = useCallback(
    async (id: number) => {
      await apiRequest(`/api/goals/${id}`, { method: 'DELETE' });
      setSnapshot((prev) => (prev ? { ...prev, goals: prev.goals.filter((g) => g.id !== id) } : prev));
      addToast('Goal deleted');
    },
    [addToast]
  );

  const resources = useMemo(() => snapshot?.resources ?? [], [snapshot]);

  const addResource = useCallback(
    async (payload: {
      title: string;
      type: ResourceType;
      skill: string;
      sharedWithId: number | null;
      url?: string;
      content: string;
    }) => {
      const res = await apiRequest<{ resource: LearningResource }>('/api/resources', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setSnapshot((prev) => {
        if (!prev) return prev;
        if (prev.resources.some((r) => r.id === res.resource.id)) return prev;
        return { ...prev, resources: [res.resource, ...prev.resources] };
      });
      addToast('Resource saved', 'success');
    },
    [addToast]
  );

  const deleteResource = useCallback(
    async (id: number) => {
      await apiRequest(`/api/resources/${id}`, { method: 'DELETE' });
      setSnapshot((prev) =>
        prev ? { ...prev, resources: prev.resources.filter((r) => r.id !== id) } : prev
      );
      addToast('Resource removed');
    },
    [addToast]
  );

  // Notifications & Safety
  const notifications = useMemo(() => snapshot?.notifications ?? [], [snapshot]);

  const markNotificationRead = useCallback(async (id: number) => {
    await apiRequest(`/api/notifications/${id}/read`, { method: 'PATCH' });
    setSnapshot((prev) =>
      prev
        ? {
            ...prev,
            notifications: prev.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
          }
        : prev
    );
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    await apiRequest('/api/notifications/read-all', { method: 'POST' });
    setSnapshot((prev) =>
      prev
        ? { ...prev, notifications: prev.notifications.map((n) => ({ ...n, read: true })) }
        : prev
    );
  }, []);

  const reportUser = useCallback(
    async (reportedUserId: number, reason: string, details: string) => {
      await apiRequest('/api/reports', {
        method: 'POST',
        body: JSON.stringify({ reportedUserId, reason, details }),
      });
      addToast('Report submitted for moderation review');
    },
    [addToast]
  );

  const blockUser = useCallback(
    async (userId: number) => {
      const res = await apiRequest<{ blockedUserIds: number[] }>('/api/blocks', {
        method: 'POST',
        body: JSON.stringify({ userId }),
      });
      setSnapshot((prev) =>
        prev ? { ...prev, currentUser: { ...prev.currentUser, blockedUserIds: res.blockedUserIds } } : prev
      );
      addToast('User blocked');
    },
    [addToast]
  );

  const unblockUser = useCallback(
    async (userId: number) => {
      const res = await apiRequest<{ blockedUserIds: number[] }>(`/api/blocks/${userId}`, {
        method: 'DELETE',
      });
      setSnapshot((prev) =>
        prev ? { ...prev, currentUser: { ...prev.currentUser, blockedUserIds: res.blockedUserIds } } : prev
      );
      addToast('User unblocked');
    },
    [addToast]
  );

  const blockedUsers = useMemo(() => {
    if (!currentUser) return [];
    return currentUser.blockedUserIds
      .map((id) => usersWithPresence.find((u) => u.id === id))
      .filter((u): u is PublicUser => Boolean(u));
  }, [currentUser, usersWithPresence]);

  // Support & Admin
  const supportTickets = useMemo(() => {
    if (!snapshot || !currentUser) return [];
    return snapshot.tickets.filter((t) => t.userId === currentUser.id);
  }, [snapshot, currentUser]);

  const submitSupportTicket = useCallback(
    async (payload: { category: string; subject: string; message: string; guestName?: string; guestEmail?: string }) => {
      const res = await apiRequest<{ ticket: SupportTicket }>('/api/tickets', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setSnapshot((prev) => (prev ? { ...prev, tickets: [res.ticket, ...prev.tickets] } : prev));
      addToast('Support request submitted', 'success');
    },
    [addToast]
  );

  const adminUsers = useMemo(() => {
    if (currentUser?.role !== 'admin') return [];
    return usersWithPresence.filter((u) => u.role === 'user');
  }, [usersWithPresence, currentUser]);

  const adminReports = useMemo(() => {
    if (!snapshot || currentUser?.role !== 'admin') return [];
    return snapshot.reports;
  }, [snapshot, currentUser]);

  const adminTickets = useMemo(() => {
    if (!snapshot || currentUser?.role !== 'admin') return [];
    return snapshot.tickets;
  }, [snapshot, currentUser]);

  const adminToggleUser = useCallback(
    async (id: number) => {
      const res = await apiRequest<{ id: number; active: boolean }>(`/api/admin/users/${id}/toggle-active`, {
        method: 'PATCH',
      });
      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              users: prev.users.map((u) => (u.id === res.id ? { ...u, active: res.active } : u)),
            }
          : prev
      );
    },
    []
  );

  const adminToggleVerified = useCallback(
    async (id: number) => {
      const res = await apiRequest<{ id: number; emailVerified: boolean }>(
        `/api/admin/users/${id}/toggle-verified`,
        { method: 'PATCH' }
      );
      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              users: prev.users.map((u) =>
                u.id === res.id ? { ...u, emailVerified: res.emailVerified } : u
              ),
            }
          : prev
      );
    },
    []
  );

  const adminResolveReport = useCallback(
    async (id: number, adminNote: string, deactivateAccount: boolean) => {
      const res = await apiRequest<{ report: UserReport }>(`/api/admin/reports/${id}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ adminNote, deactivateAccount }),
      });
      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              reports: prev.reports.map((r) => (r.id === id ? res.report : r)),
            }
          : prev
      );
      if (deactivateAccount) await refreshSnapshot();
      addToast('Report resolved');
    },
    [addToast, refreshSnapshot]
  );

  const adminRespondTicket = useCallback(
    async (id: number, status: string, adminReply: string) => {
      const res = await apiRequest<{ ticket: SupportTicket }>(`/api/admin/tickets/${id}/respond`, {
        method: 'POST',
        body: JSON.stringify({ status, adminReply }),
      });
      setSnapshot((prev) =>
        prev
          ? { ...prev, tickets: prev.tickets.map((t) => (t.id === id ? res.ticket : t)) }
          : prev
      );
      addToast('Support reply sent', 'success');
    },
    [addToast]
  );

  const resetDemoData = useCallback(async () => {
    addToast('Sample seed reset is disabled — SkillSwap runs with real users only.', 'info');
  }, [addToast]);

  const value: SkillSwapContextValue = {
    loading,
    loadError,
    retryLoad: initSession,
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
    register,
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
