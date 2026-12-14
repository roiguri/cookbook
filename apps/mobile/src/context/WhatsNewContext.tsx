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
  dismissWhatsNew: () => Promise<void>;
  openWhatsNewPreview: (tipsToShow: CookbookTip[]) => void;
}

const WhatsNewContext = createContext<WhatsNewContextValue>({
  visible: false,
  tips: [],
  currentVersion: '0.9.0',
  dismissWhatsNew: async () => {},
  openWhatsNewPreview: () => {},
});

export function WhatsNewProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { ready: onboardingReady, visible: onboardingVisible } = useOnboarding();

  const currentVersion = useMemo(() => getCurrentAppVersion(), []);
  const [checked, setChecked] = useState(false);
  const [visible, setVisible] = useState(false);
  const [tips, setTips] = useState<CookbookTip[]>([]);
  const [isPreview, setIsPreview] = useState(false);

  useEffect(() => {
    if (checked || !onboardingReady || onboardingVisible) return;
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

        // Fresh install (or pre-tracking user without stored version): seed currentVersion silently
        // so we never stack What's New on top of Onboarding or surprise users on first install.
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
        });

        if (unseen.length > 0) {
          setTips(unseen);
          setIsPreview(false);
          setVisible(true);
        } else {
          // Silent/hotfix release with no user-facing highlights: advance stored version quietly
          await AsyncStorage.setItem(LAST_SEEN_APP_VERSION_KEY, currentVersion);
        }
      } catch {
        // Non-fatal: never block app usage if AsyncStorage fails
      } finally {
        if (active) setChecked(true);
      }
    })();

    return () => {
      active = false;
    };
  }, [checked, onboardingReady, onboardingVisible, pathname, currentVersion]);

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

  const value = useMemo<WhatsNewContextValue>(
    () => ({
      visible,
      tips,
      currentVersion,
      dismissWhatsNew,
      openWhatsNewPreview,
    }),
    [visible, tips, currentVersion, dismissWhatsNew, openWhatsNewPreview],
  );

  return <WhatsNewContext.Provider value={value}>{children}</WhatsNewContext.Provider>;
}

export function useWhatsNew(): WhatsNewContextValue {
  return useContext(WhatsNewContext);
}
