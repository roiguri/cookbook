import AsyncStorage from '@react-native-async-storage/async-storage';
import { arrayRemove, arrayUnion } from '../_firebase/firestore-adapter';
import { captureError } from '../logger';
import { UserService } from './user-service';

export interface ToTryChangeDetail {
  recipeId: string;
  isToTry: boolean;
  userId: string;
}

type ToTryChangeListener = (detail: ToTryChangeDetail) => void;

const CACHE_KEY_PREFIX = 'cookbook:cache:toTryIds:';

interface ToTryCacheState {
  uid: string | null;
  ids: string[];
  loaded: boolean;
}

let cache: ToTryCacheState = {
  uid: null,
  ids: [],
  loaded: false,
};

let inFlightUid: string | null = null;
let inFlightPromise: Promise<string[]> | null = null;
const listeners = new Set<ToTryChangeListener>();

function emitToTryChange(detail: ToTryChangeDetail): void {
  for (const listener of Array.from(listeners)) {
    try {
      listener(detail);
    } catch {
      // Never let one subscriber break others
    }
  }
}

async function saveOfflineToTry(uid: string, ids: string[]): Promise<void> {
  try {
    await AsyncStorage.setItem(`${CACHE_KEY_PREFIX}${uid}`, JSON.stringify(ids));
  } catch {
    // Best-effort offline cache
  }
}

async function readOfflineToTry(uid: string): Promise<string[] | null> {
  try {
    const raw = await AsyncStorage.getItem(`${CACHE_KEY_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : null;
  } catch {
    return null;
  }
}

function updateMemoryCache(uid: string, recipeId: string, isToTry: boolean): string[] {
  if (cache.uid !== uid) {
    cache = { uid, ids: [], loaded: false };
  }
  const nextSet = new Set(cache.ids);
  if (isToTry) {
    nextSet.add(recipeId);
  } else {
    nextSet.delete(recipeId);
  }
  cache.ids = Array.from(nextSet);
  return [...cache.ids];
}

export const ToTryService = {
  /**
   * Fetch user's personal "לנסות" recipe IDs from `users/{uid}.toTryIds`.
   */
  async getToTryIds(uid: string): Promise<string[]> {
    if (!uid) return [];

    if (cache.uid === uid && cache.loaded) {
      return [...cache.ids];
    }

    if (inFlightPromise && inFlightUid === uid) {
      return inFlightPromise;
    }

    inFlightUid = uid;
    inFlightPromise = (async () => {
      try {
        const userDoc = (await UserService.get(uid)) as Record<string, any> | null;
        const ids = Array.isArray(userDoc?.toTryIds)
          ? userDoc.toTryIds.filter((id: unknown): id is string => typeof id === 'string')
          : [];
        cache = { uid, ids, loaded: true };
        void saveOfflineToTry(uid, ids);
        return [...ids];
      } catch (err) {
        const offline = await readOfflineToTry(uid);
        if (offline) {
          cache = { uid, ids: offline, loaded: true };
          return [...offline];
        }
        captureError(err, { service: 'toTry', op: 'getToTryIds', uid });
        return cache.uid === uid ? [...cache.ids] : [];
      } finally {
        if (inFlightUid === uid) {
          inFlightUid = null;
          inFlightPromise = null;
        }
      }
    })();

    return inFlightPromise;
  },

  /**
   * Toggle membership of `recipeId` in `users/{uid}.toTryIds`.
   * Returns the new state (`true` = in to-try, `false` = removed).
   */
  async toggleToTry(uid: string, recipeId: string, currentIds?: string[]): Promise<boolean> {
    if (!uid) throw new Error('ToTryService.toggleToTry: uid is required');
    if (!recipeId) throw new Error('ToTryService.toggleToTry: recipeId is required');

    const baseline = Array.isArray(currentIds)
      ? [...currentIds]
      : await ToTryService.getToTryIds(uid);
    if (cache.uid !== uid || !cache.loaded) {
      cache = { uid, ids: [...baseline], loaded: true };
    }

    const wasToTry = baseline.includes(recipeId);
    const nextIsToTry = !wasToTry;

    const optimisticIds = updateMemoryCache(uid, recipeId, nextIsToTry);
    emitToTryChange({ recipeId, isToTry: nextIsToTry, userId: uid });

    try {
      await UserService.update(uid, {
        toTryIds: (nextIsToTry ? arrayUnion(recipeId) : arrayRemove(recipeId)) as any,
      });
      void saveOfflineToTry(uid, optimisticIds);
      return nextIsToTry;
    } catch (err) {
      updateMemoryCache(uid, recipeId, wasToTry);
      emitToTryChange({ recipeId, isToTry: wasToTry, userId: uid });
      captureError(err, { service: 'toTry', op: 'toggleToTry', uid, recipeId });
      throw err;
    }
  },

  /**
   * Explicitly remove `recipeId` from `users/{uid}.toTryIds`.
   */
  async removeFromToTry(uid: string, recipeId: string): Promise<void> {
    if (!uid || !recipeId) return;
    const optimisticIds = updateMemoryCache(uid, recipeId, false);
    emitToTryChange({ recipeId, isToTry: false, userId: uid });
    try {
      await UserService.update(uid, {
        toTryIds: arrayRemove(recipeId) as any,
      });
      void saveOfflineToTry(uid, optimisticIds);
    } catch (err) {
      captureError(err, { service: 'toTry', op: 'removeFromToTry', uid, recipeId });
      throw err;
    }
  },

  subscribeToTryChanges(cb: ToTryChangeListener): () => void {
    listeners.add(cb);
    return () => {
      listeners.delete(cb);
    };
  },

  clearCache(): void {
    cache = { uid: null, ids: [], loaded: false };
    inFlightUid = null;
    inFlightPromise = null;
  },
};
