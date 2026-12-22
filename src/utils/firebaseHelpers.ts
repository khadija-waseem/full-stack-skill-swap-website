export function uidToAppId(uid: string): number {
  // Deterministic positive 31-bit integer (FNV-1a variant) so existing numeric UI props stay stable across devices
  let hash = 0x811c9dc5;
  for (let i = 0; i < uid.length; i += 1) {
    hash ^= uid.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const positive = (hash >>> 0) % 2_000_000_000;
  return positive > 0 ? positive : 1;
}

export function newNumericId(): number {
  return Date.now() * 100 + Math.floor(Math.random() * 100);
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function formatFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err && typeof err.code === 'string'
      ? err.code
      : '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. If you signed up with Google, use "Continue with Google".';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in or using "Forgot password?".';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes and try again.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before finishing.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the sign-in popup. Please allow popups for this site and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not enabled in Firebase Console yet. Use "Continue with Google" for instant sign-in, or enable Email/Password under Authentication → Sign-in method.';
    case 'auth/requires-recent-login':
      return 'For security, please sign out and sign in again before changing your password.';
    case 'auth/network-request-failed':
      return 'Network error. Please check your internet connection and try again.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed.';
  }
}
