export type SkillLevel = 'Beginner' | 'Intermediate' | 'Advanced';
export type AvailabilityStatus = 'online' | 'unavailable' | 'offline';
export type UserRole = 'user' | 'admin';
export type SessionStatus = 'pending' | 'accepted' | 'rejected' | 'completed' | 'cancelled';
export type ResourceType = 'document' | 'link' | 'note';

export interface Skill {
  name: string;
  level: SkillLevel;
  category: string;
}

export interface PrivacyPrefs {
  showBio: boolean;
  showAvailability: boolean;
  showReviews: boolean;
  showOnlineStatus: boolean;
}

export interface NotificationPrefs {
  sessionRequests: boolean;
  sessionUpdates: boolean;
  messages: boolean;
  approachingReminders: boolean;
  credits: boolean;
  reviews: boolean;
}

export interface ReviewItem {
  id: number;
  to: number;
  from: number;
  fromName?: string;
  session: number | null;
  stars: number;
  text: string;
  createdAt: string;
}

export interface PlatformReview {
  id: number;
  userId: number | null;
  authorName: string;
  stars: number;
  comment: string;
  createdAt: string;
}

export interface User {
  id: number;
  name: string;
  email: string;
  passwordHash?: string;
  bio: string;
  role: UserRole;
  active: boolean;
  emailVerified: boolean;
  verificationCode?: string;
  credits: number;
  teach: Skill[];
  learn: Skill[];
  days: string[];
  timeSlots: string[];
  availabilityStatus: AvailabilityStatus;
  privacy: PrivacyPrefs;
  notificationPrefs: NotificationPrefs;
  blockedUserIds: number[];
  joinedAt: string;
}

export interface PublicUser extends User {
  reviewCount: number;
  reviews: ReviewItem[];
  rating: number;
}

export interface SkillMatch extends PublicUser {
  score: number;
  mutual: boolean;
  theyTeach: string | null;
  theyWant: string | null;
  sharedDays: string[];
}

export interface SessionRecord {
  id: number;
  teacherId: number;
  learnerId: number;
  skill: string;
  date: string;
  time: string;
  durationMins: number;
  notes: string;
  exchangeMode: 'mutual' | 'credit';
  status: SessionStatus;
  by: number;
  cancelReason?: string;
  rescheduledFrom?: string;
  createdAt: string;
}

export interface EnrichedSession extends SessionRecord {
  role: 'teach' | 'learn';
  partner: PublicUser;
  canAct: boolean;
  reviewed: boolean;
}

export interface ChatMessage {
  id: number;
  from: number;
  text: string;
  resourceId?: number | null;
  at: number;
}

export interface CreditTransaction {
  id: number;
  userId: number;
  type: string;
  amount: number;
  balanceAfter: number;
  skill: string;
  partnerName: string;
  sessionId?: number;
  description: string;
  createdAt: string;
}

export interface LearningGoal {
  id: number;
  userId: number;
  skill: string;
  targetLevel: SkillLevel;
  targetSessions: number;
  completedSessions: number;
  deadline: string;
  notes: string;
  createdAt: string;
}

export interface LearningResource {
  id: number;
  ownerId: number;
  ownerName: string;
  sharedWithId: number | null;
  sharedWithName: string;
  title: string;
  type: ResourceType;
  skill: string;
  url?: string;
  content: string;
  fileName?: string;
  fileType?: string;
  fileSize?: number;
  hasFile?: boolean;
  createdAt: string;
}

export interface NotificationItem {
  id: number;
  userId: number;
  category: string;
  title: string;
  message: string;
  linkView: string;
  read: boolean;
  createdAt: string;
}

export interface UserReport {
  id: number;
  reporterId: number;
  reporterName: string;
  reportedUserId: number;
  reportedUserName: string;
  reason: string;
  details: string;
  status: string;
  adminNote?: string;
  createdAt: string;
}

export interface SupportTicket {
  id: number;
  userId: number;
  userName: string;
  userEmail: string;
  category: string;
  subject: string;
  message: string;
  status: string;
  adminReply?: string;
  repliedAt?: string;
  createdAt: string;
}

export interface ToastItem {
  id: number;
  message: string;
  tone: 'success' | 'danger' | 'info' | 'dark';
}
