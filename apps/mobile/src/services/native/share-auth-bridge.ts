import { NativeModules, Platform } from 'react-native';

interface NativeShareAuthBridge {
  saveSession: (
    uid: string,
    refreshToken: string,
    apiKey: string,
    projectId: string,
    storageBucket: string,
    isApproved: boolean,
  ) => void;
  clearSession: () => void;
}

function getNativeBridge(): NativeShareAuthBridge | null {
  if (Platform.OS !== 'android') return null;
  const mod = NativeModules?.ShareAuthBridge as NativeShareAuthBridge | undefined;
  if (!mod || typeof mod.saveSession !== 'function' || typeof mod.clearSession !== 'function') {
    return null;
  }
  return mod;
}

export interface ShareBridgeSessionPayload {
  uid: string;
  refreshToken: string;
  apiKey: string;
  projectId: string;
  storageBucket: string;
  isApproved: boolean;
}

/**
 * Mirrors the active Firebase Auth refresh token + project metadata into Android's
 * MODE_PRIVATE SharedPreferences so the lightweight native `ShareReceiverActivity`
 * can queue background import jobs without booting React Native.
 */
export const ShareAuthBridge = {
  saveSession(payload: ShareBridgeSessionPayload): void {
    const bridge = getNativeBridge();
    if (!bridge) return;
    if (!payload.uid || !payload.refreshToken || !payload.apiKey || !payload.projectId) {
      return;
    }
    try {
      bridge.saveSession(
        payload.uid,
        payload.refreshToken,
        payload.apiKey,
        payload.projectId,
        payload.storageBucket || '',
        Boolean(payload.isApproved),
      );
    } catch {
      // Non-fatal: fallback to in-app share if native module unavailable
    }
  },

  clearSession(): void {
    const bridge = getNativeBridge();
    if (!bridge) return;
    try {
      bridge.clearSession();
    } catch {
      // Ignore cleanup errors
    }
  },
};
