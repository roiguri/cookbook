import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { usePathname } from 'expo-router';
import {
  compareSemver,
  getUnseenWhatsNewTips,
  type CookbookTip,
} from '@cookbook/core/cookbook-tips';
import { LAST_SEEN_APP_VERSION_KEY, useOnboarding } from '@/context/OnboardingContext';
import { useSession } from '@/context/SessionContext';

export const SEEN_TIPS_STORAGE_KEY = 'cookbook:seen_tips_v1';

function getCurrentAppVersion(): string {
  const extra = (Constants.expoConfig?.extra || {}) as Record<string, any>;
  return String(extra.appVersion || Constants.expoConfig?.version || '0.9.0');
}

function isE2eRuntime(): boolean {
  const extra = (Constants.expoConfig?.extra || {}) as Record<string, any>;
  return String(extra.appVariant || '') === 'e2e';
}

function getRuntimePlatform(): 'android' | 'ios' {
  return Platform.OS === 'ios' ? 'ios' : 'android';
}

export interface WhatsNewContextValue {
  visible: boolean;
  tips: CookbookTip[];
  currentVersion: string;
  seenTipIds: ReadonlySet<string>;
  markTipSeen: (tipId: string) => void;
  dismissWhatsNew: () => Promise<void>;
  openWhatsNewPreview: (tipsToShow: CookbookTip[]) => void;
  reopenWhatsNew: () => void;
}

const WhatsNewContext = createContext<WhatsNewContextValue>({
  visible: false,
  tips: [],
  currentVersion: '0.9.0',
  seenTipIds: new Set<string>(),
  markTipSeen: () => {},
  dismissWhatsNew: async () => {},
  openWhatsNewPreview: () => {},
  reopenWhatsNew: () => {},
});

export function WhatsNewProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { ready: onboardingReady, visible: onboardingVisible } = useOnboarding();
  const { role, loading: sessionLoading } = useSession();

  const currentVersion = useMemo(() => getCurrentAppVersion(), []);
  const [checked, setChecked] = useState(false);
  const [visible, setVisible] = useState(false);
  const [tips, setTips] = useState<CookbookTip[]>([]);
  const [isPreview, setIsPreview] = useState(false);
  const [seenTipIds, setSeenTipIds] = useState<Set<string>>(() => new Set());

  // Hydrate seen tip IDs once on mount
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(SEEN_TIPS_STORAGE_KEY);
        if (!active || !raw) return;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setSeenTipIds(new Set(parsed.filter((v): v is string => typeof v === 'string')));
        }
      } catch {
        // Ignore malformed storage
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (checked || !onboardingReady || onboardingVisible || sessionLoading) return;
    if (isE2eRuntime()) {
      setChecked(true);
      return;
    }
    if (pathname !== '/home' && pathname !== '/') return;

    let active = true;
    (async () => {
      try {
        const lastSeenVersion = await AsyncStorage.getItem(LAST_SEEN_APP_VERSION_KEY);
        if (!active) return;

        if (!lastSeenVersion) {
          await AsyncStorage.setItem(LAST_SEEN_APP_VERSION_KEY, currentVersion);
          return;
        }

        if (compareSemver(currentVersion, lastSeenVersion) <= 0) {
          return;
        }

        const unseen = getUnseenWhatsNewTips({
          lastSeenVersion,
          currentVersion,
          platform: getRuntimePlatform(),
          role,
        });

        if (unseen.length > 0) {
          setTips(unseen);
          setIsPreview(false);
          setVisible(true);
        } else {
          await AsyncStorage.setItem(LAST_SEEN_APP_VERSION_KEY, currentVersion);
        }
      } catch {
        // Non-fatal
      } finally {
        if (active) setChecked(true);
      }
    })();

    return () => {
      active = false;
    };
  }, [checked, onboardingReady, onboardingVisible, sessionLoading, pathname, currentVersion, role]);

  const markTipSeen = useCallback((tipId: string) => {
    if (!tipId) return;
    setSeenTipIds((prev) => {
      if (prev.has(tipId)) return prev;
      const next = new Set(prev);
      next.add(tipId);
      AsyncStorage.setItem(SEEN_TIPS_STORAGE_KEY, JSON.stringify([...next])).catch(() => {});
      return next;
    });
  }, []);

  const dismissWhatsNew = useCallback(async () => {
    setVisible(false);
    if (!isPreview) {
      try {
        await AsyncStorage.setItem(LAST_SEEN_APP_VERSION_KEY, currentVersion);
      } catch {
        // Best-effort persistence
      }
    }
    setIsPreview(false);
  }, [currentVersion, isPreview]);

  const openWhatsNewPreview = useCallback((tipsToShow: CookbookTip[]) => {
    if (!tipsToShow || tipsToShow.length === 0) return;
    setTips(tipsToShow);
    setIsPreview(true);
    setVisible(true);
  }, []);

  const reopenWhatsNew = useCallback(() => {
    if (tips.length === 0) return;
    setVisible(true);
  }, [tips.length]);

  const value = useMemo<WhatsNewContextValue>(
    () => ({
      visible,
      tips,
      currentVersion,
      seenTipIds,
      markTipSeen,
      dismissWhatsNew,
      openWhatsNewPreview,
      reopenWhatsNew,
    }),
    [
      visible,
      tips,
      currentVersion,
      seenTipIds,
      markTipSeen,
      dismissWhatsNew,
      openWhatsNewPreview,
      reopenWhatsNew,
    ],
  );

  return <WhatsNewContext.Provider value={value}>{children}</WhatsNewContext.Provider>;
}

export function useWhatsNew(): WhatsNewContextValue {
  return useContext(WhatsNewContext);
}
