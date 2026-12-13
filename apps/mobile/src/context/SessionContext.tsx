import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { captureError, setTelemetryUser } from '@/services/logger';
import {
  clearNativeShareSession,
  fetchUserProfile,
  getAuthUserSnapshot,
  initializeBackend,
  onAuthSessionChanged,
  subscribeUserProfile,
  syncNativeShareSession,
  type UserProfileDoc,
  type UserRole,
} from '@/services/users/session-service';

const CACHED_PROFILE_PREFIX = 'cookbook:cached_profile_v1:';
const PROFILE_BOOTSTRAP_TIMEOUT_MS = 2500;

function pickCacheableProfile(doc: UserProfileDoc): UserProfileDoc {
  return {
    id: doc.id,
    fullName: doc.fullName,
    email: doc.email,
    role: doc.role,
    avatarUrl: doc.avatarUrl ?? null,
    avatarConfig: doc.avatarConfig ?? null,
  };
}

async function readCachedProfile(uid: string): Promise<UserProfileDoc | null> {
  try {
    const raw = await AsyncStorage.getItem(`${CACHED_PROFILE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserProfileDoc | null;
    if (!parsed || typeof parsed !== 'object' || parsed.id !== uid) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function writeCachedProfile(uid: string, doc: UserProfileDoc | null): Promise<void> {
  try {
    if (!doc) {
      await AsyncStorage.removeItem(`${CACHED_PROFILE_PREFIX}${uid}`);
    } else {
      await AsyncStorage.setItem(
        `${CACHED_PROFILE_PREFIX}${uid}`,
        JSON.stringify(pickCacheableProfile(doc)),
      );
    }
  } catch {
    // Best-effort local cache
  }
}

export interface SessionUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  providerIds: string[];
}

export type BeforeSignOutHook = (uid: string) => Promise<void> | void;

interface SessionContextValue {
  user: SessionUser | null;
  profile: UserProfileDoc | null;
  role: UserRole;
  loading: boolean;
  isAuthenticated: boolean;
  isApproved: boolean;
  isManager: boolean;
  refreshProfile: () => Promise<void>;
  registerBeforeSignOutHook: (hook: BeforeSignOutHook) => () => void;
  runBeforeSignOutHooks: (uid: string) => Promise<void>;
}

const beforeSignOutRegistry = new Set<BeforeSignOutHook>();

export function registerGlobalBeforeSignOutHook(hook: BeforeSignOutHook): () => void {
  beforeSignOutRegistry.add(hook);
  return () => beforeSignOutRegistry.delete(hook);
}

export async function executeGlobalBeforeSignOutHooks(uid: string): Promise<void> {
  for (const hook of Array.from(beforeSignOutRegistry)) {
    try {
      await hook(uid);
    } catch (err) {
      captureError(err, { service: 'session', op: 'beforeSignOutHook', uid });
    }
  }
}

const SessionContext = createContext<SessionContextValue>({
  user: null,
  profile: null,
  role: 'guest',
  loading: true,
  isAuthenticated: false,
  isApproved: false,
  isManager: false,
  refreshProfile: async () => {},
  registerBeforeSignOutHook: registerGlobalBeforeSignOutHook,
  runBeforeSignOutHooks: executeGlobalBeforeSignOutHooks,
});

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [profile, setProfile] = useState<UserProfileDoc | null>(null);
  const [loading, setLoading] = useState(true);
  const unsubProfileRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    initializeBackend();
    let lastUid: string | null = null;
    let bootstrapTimer: ReturnType<typeof setTimeout> | null = null;

    const clearBootstrapTimer = () => {
      if (bootstrapTimer !== null) {
        clearTimeout(bootstrapTimer);
        bootstrapTimer = null;
      }
    };

    const unsubAuth = onAuthSessionChanged((fbUser) => {
      clearBootstrapTimer();
      if (unsubProfileRef.current) {
        unsubProfileRef.current();
        unsubProfileRef.current = null;
      }

      if (!fbUser) {
        if (lastUid) {
          void writeCachedProfile(lastUid, null);
          lastUid = null;
        }
        setUser(null);
        setProfile(null);
        setTelemetryUser(null, 'guest');
        clearNativeShareSession();
        setLoading(false);
        return;
      }

      lastUid = fbUser.uid;
      const mapped: SessionUser = {
        uid: fbUser.uid,
        email: fbUser.email,
        displayName: fbUser.displayName,
        providerIds: (fbUser.providerData || []).map((p) => p.providerId),
      };
      setUser(mapped);

      let liveSnapshotReceived = false;

      // Hydrate immediately from cached profile so cold start resolves in ~100ms
      // even offline, while Firestore snapshot refreshes silently in the background.
      void readCachedProfile(fbUser.uid).then((cached) => {
        if (liveSnapshotReceived || lastUid !== fbUser.uid || !cached) return;
        setProfile(cached);
        const cachedRole: UserRole = cached.role || 'user';
        setTelemetryUser(fbUser.uid, cachedRole);
        syncNativeShareSession(fbUser, cachedRole);
        setLoading(false);
      });

      // Safety cap if first-ever login on this device happens offline / slow network
      bootstrapTimer = setTimeout(() => {
        if (liveSnapshotReceived || lastUid !== fbUser.uid) return;
        setLoading(false);
      }, PROFILE_BOOTSTRAP_TIMEOUT_MS);

      unsubProfileRef.current = subscribeUserProfile(
        fbUser.uid,
        (doc) => {
          liveSnapshotReceived = true;
          clearBootstrapTimer();
          setProfile(doc);
          void writeCachedProfile(fbUser.uid, doc);
          const resolvedRole: UserRole = doc?.role || 'user';
          setTelemetryUser(fbUser.uid, resolvedRole);
          syncNativeShareSession(fbUser, resolvedRole);
          setLoading(false);
        },
        (err) => {
          liveSnapshotReceived = true;
          clearBootstrapTimer();
          captureError(err, { service: 'session', op: 'subscribeUserProfile', uid: fbUser.uid });
          setTelemetryUser(fbUser.uid, 'user');
          syncNativeShareSession(fbUser, 'user');
          setLoading(false);
        },
      );
    });

    return () => {
      clearBootstrapTimer();
      unsubAuth();
      if (unsubProfileRef.current) unsubProfileRef.current();
    };
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!user?.uid) return;
    try {
      const fbUser = getAuthUserSnapshot();
      if (fbUser && fbUser.uid === user.uid) {
        setUser({
          uid: fbUser.uid,
          email: fbUser.email,
          displayName: fbUser.displayName,
          providerIds: (fbUser.providerData || []).map((p) => p.providerId),
        });
      }
      const fresh = await fetchUserProfile(user.uid);
      setProfile(fresh);
      void writeCachedProfile(user.uid, fresh);
      setTelemetryUser(user.uid, fresh?.role || 'user');
    } catch (err) {
      captureError(err, { service: 'session', op: 'refreshProfile', uid: user.uid });
    }
  }, [user?.uid]);

  const role: UserRole = !user ? 'guest' : profile?.role || 'user';
  const isAuthenticated = Boolean(user);
  const isApproved = role === 'approved' || role === 'manager';
  const isManager = role === 'manager';

  return (
    <SessionContext.Provider
      value={{
        user,
        profile,
        role,
        loading,
        isAuthenticated,
        isApproved,
        isManager,
        refreshProfile,
        registerBeforeSignOutHook: registerGlobalBeforeSignOutHook,
        runBeforeSignOutHooks: executeGlobalBeforeSignOutHooks,
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  return useContext(SessionContext);
}
