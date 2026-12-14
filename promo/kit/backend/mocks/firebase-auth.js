// Promo stand-in for 'firebase/auth' — everything is a no-op around the fake signed-in user.
import { fakeAuth } from './firebase-service.js';
export const browserLocalPersistence = {};
export const browserSessionPersistence = {};
export const browserPopupRedirectResolver = {};
export class GoogleAuthProvider {
  setCustomParameters() {}
  addScope() {}
}
export const EmailAuthProvider = { credential: () => ({}) };
export const setPersistence = async () => {};
export const signInWithEmailAndPassword = async () => ({ user: fakeAuth.currentUser });
export const signInWithPopup = async () => ({ user: fakeAuth.currentUser });
export const createUserWithEmailAndPassword = async () => ({ user: fakeAuth.currentUser });
export const signOut = async () => {};
export const sendPasswordResetEmail = async () => {};
export const updateProfile = async () => {};
export const updatePassword = async () => {};
export const reauthenticateWithCredential = async () => {};
export const linkWithPopup = async () => ({});
export const unlink = async () => ({});
export const onAuthStateChanged = (auth, cb) => fakeAuth.onAuthStateChanged(cb);
export const getAuth = () => fakeAuth;
export const initializeAuth = () => fakeAuth;
