// Promo stand-in for src/js/services/_firebase/firebase-service.js: fake auth, no network.
const scene = globalThis.__PROMO_SCENE__ || {};
const demoUser = scene.signedOut
  ? null
  : {
      uid: scene.uid || 'promo-demo-user',
      email: scene.uid === 'promo-manager' ? 'manager@example.com' : 'noa@example.com',
      displayName: scene.displayName || 'נועה',
      photoURL: null,
      emailVerified: true,
      providerData: [{ providerId: 'password' }],
      getIdToken: async () => 'promo-token',
      getIdTokenResult: async () => ({ claims: {} }),
      reload: async () => {},
    };

const authListeners = new Set();
export const fakeAuth = {
  currentUser: demoUser,
  onAuthStateChanged(cb) {
    authListeners.add(cb);
    setTimeout(() => cb(fakeAuth.currentUser), 0);
    return () => authListeners.delete(cb);
  },
  _emit() {
    for (const cb of authListeners) cb(fakeAuth.currentUser);
  },
};

export function initFirebase() {
  return { app: {}, auth: fakeAuth, db: {}, storage: {} };
}
export const getFirebaseApp = () => ({});
export const getAuthInstance = () => fakeAuth;
export const getFirestoreInstance = () => ({});
export const getStorageInstance = () => ({});
