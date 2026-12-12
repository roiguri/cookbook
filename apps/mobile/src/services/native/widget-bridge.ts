import { NativeModules, Platform } from 'react-native';

export type AndroidWidgetKey = 'search' | 'shortcuts' | 'pinned' | 'daily';

export interface WidgetRecipeSnapshot {
  id: string;
  title: string;
  category: string;
  timeLabel: string;
  difficulty: string;
  imageUrl: string;
}

interface NativeWidgetBridge {
  setReadyImportCount: (count: number) => void;
  savePinnedRecipes: (widgetId: number, recipesJson: string) => void;
  getPinnedRecipes: (widgetId: number) => Promise<string>;
  syncDailyPool: (recipesJson: string) => void;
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

  savePinnedRecipes(widgetId: number, items: WidgetRecipeSnapshot[]): void {
    const bridge = getNativeBridge();
    if (!bridge || typeof bridge.savePinnedRecipes !== 'function') return;
    try {
      bridge.savePinnedRecipes(widgetId, JSON.stringify(items.slice(0, 6)));
    } catch {
      // Non-fatal
    }
  },

  async getPinnedRecipes(widgetId: number): Promise<WidgetRecipeSnapshot[]> {
    const bridge = getNativeBridge();
    if (!bridge || typeof bridge.getPinnedRecipes !== 'function') return [];
    try {
      const raw = await bridge.getPinnedRecipes(widgetId);
      const parsed = JSON.parse(raw || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  syncDailyPool(items: WidgetRecipeSnapshot[]): void {
    const bridge = getNativeBridge();
    if (!bridge || typeof bridge.syncDailyPool !== 'function') return;
    try {
      bridge.syncDailyPool(JSON.stringify(items.slice(0, 24)));
    } catch {
      // Non-fatal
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
