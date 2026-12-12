import { NativeModules, Platform } from 'react-native';

export type AndroidWidgetKey = 'search' | 'shortcuts';

interface NativeWidgetBridge {
  setReadyImportCount: (count: number) => void;
  requestPinWidget: (widgetKey: string) => Promise<boolean>;
}

function getNativeBridge(): NativeWidgetBridge | null {
  if (Platform.OS !== 'android') return null;
  const mod = NativeModules?.WidgetBridge as NativeWidgetBridge | undefined;
  if (!mod || typeof mod.setReadyImportCount !== 'function') {
    return null;
  }
  return mod;
}

/**
 * Syncs glanceable Cookbook state into Android SharedPreferences for home screen
 * widgets and exposes Android 8+ one-tap widget pinning (used by Onboarding #449).
 */
export const WidgetBridge = {
  setReadyImportCount(count: number): void {
    const bridge = getNativeBridge();
    if (!bridge) return;
    try {
      bridge.setReadyImportCount(Math.max(0, Math.floor(Number(count) || 0)));
    } catch {
      // Non-fatal on unsupported runtimes
    }
  },

  async requestPinWidget(widgetKey: AndroidWidgetKey): Promise<boolean> {
    const bridge = getNativeBridge();
    if (!bridge || typeof bridge.requestPinWidget !== 'function') return false;
    try {
      return Boolean(await bridge.requestPinWidget(widgetKey));
    } catch {
      return false;
    }
  },
};
