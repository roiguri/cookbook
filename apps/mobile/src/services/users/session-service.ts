import { ensureFirebaseReady, getFirebaseApp } from '../_firebase/firebase-app';
import {
  getCurrentAuthUser,
  subscribeAuthState,
  type FirebaseAuthUser,
} from '../_firebase/auth-adapter';
import { getDocument, subscribeDocument } from '../_firebase/firestore-adapter';
import { ShareAuthBridge } from '../native/share-auth-bridge';

export type UserRole = 'guest' | 'user' | 'approved' | 'manager';

export interface UserProfileDoc {
  id: string;
  fullName?: string;
  email?: string;
  role?: 'user' | 'approved' | 'manager';
  bio?: string;
  avatarUrl?: string | null;
  customAvatarUrl?: string | null;
  avatarConfig?: Record<string, any> | null;
  favorites?: string[];
  toTryIds?: string[];
  notificationPrefs?: Record<string, boolean>;
  createdAt?: any;
  updatedAt?: any;
}

export function initializeBackend(): void {
  ensureFirebaseReady();
}

export function getAuthUserSnapshot(): FirebaseAuthUser | null {
  return getCurrentAuthUser();
}

export function onAuthSessionChanged(cb: (user: FirebaseAuthUser | null) => void): () => void {
  return subscribeAuthState(cb);
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: UserProfileDoc | null) => void,
  onError?: (err: Error) => void,
): () => void {
  return subscribeDocument<UserProfileDoc>('users', onData, onError, uid);
}

export async function fetchUserProfile(uid: string): Promise<UserProfileDoc | null> {
  return getDocument<UserProfileDoc>('users', uid);
}

export function syncNativeShareSession(fbUser: FirebaseAuthUser, role: UserRole): void {
  const opts = getFirebaseApp().options;
  const refreshToken = (fbUser as any)?.refreshToken || '';
  ShareAuthBridge.saveSession({
    uid: fbUser.uid,
    refreshToken,
    apiKey: opts.apiKey || '',
    projectId: opts.projectId || '',
    storageBucket: opts.storageBucket || '',
    isApproved: role === 'approved' || role === 'manager',
  });
}

export function clearNativeShareSession(): void {
  ShareAuthBridge.clearSession();
}
