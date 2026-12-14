// Wraps the real SDK (for Timestamp etc.) but replaces write sentinels and the realtime API.
import { store, sentinels } from './store.js';
export * from '@firebase/firestore';
export const serverTimestamp = sentinels.serverTimestamp;
export const deleteField = sentinels.deleteField;
export const arrayUnion = sentinels.arrayUnion;
export const arrayRemove = sentinels.arrayRemove;
export const increment = sentinels.increment;
export function doc(_db, col, id) {
  return { __col: col, __id: id, id };
}
export function onSnapshot(ref, next) {
  return store.subscribe(ref.__col, ref.__id, (data) =>
    next({ exists: () => !!data, data: () => data, id: ref.__id }),
  );
}
