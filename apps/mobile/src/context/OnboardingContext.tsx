import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { usePathname } from 'expo-router';
import { useSession } from './SessionContext';

export const ONBOARDING_COMPLETED_KEY = 'cookbook:onboarding_completed_v1';
export const LAST_SEEN_APP_VERSION_KEY = 'cookbook:last_seen_app_version';

function getCurrentAppVersion(): string {
  const extra = (Constants.expoConfig?.extra || {}) as Record<string, any>;
  return String(extra.appVersion || Constants.expoConfig?.version || '0.9.0');
}

function isE2eRuntime(): boolean {
  const extra = (Constants.expoConfig?.extra || {}) as Record<string, any>;
  return String(extra.appVariant || '') === 'e2e';
}

export interface OnboardingContextValue {
  visible: boolean;
  isReplay: boolean;
  completeOnboarding: () => Promise<void>;
  replayOnboarding: () => void;
}

const OnboardingContext = createContext<OnboardingContextValue>({
  visible: false,
  isReplay: false,
  completeOnboarding: async () => {},
  replayOnboarding: () => {},
});

export function OnboardingProvider({ children }: { children: React.ReactNode }) {
  const { loading: sessionLoading } = useSession();
  const pathname = usePathname();

  const [checkedStorage, setCheckedStorage] = useState(false);
  const [hasCompleted, setHasCompleted] = useState(true);
  const [visible, setVisible] = useState(false);
  const [isReplay, setIsReplay] = useState(false);

  // Read completion state once on boot
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const stored = await AsyncStorage.getItem(ONBOARDING_COMPLETED_KEY);
        if (!active) return;
        setHasCompleted(stored === '1');
      } catch {
        if (active) setHasCompleted(true);
      } finally {
        if (active) setCheckedStorage(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Deep-link friendly auto-open: only trigger when landing on Home (never hijack a deep link)
  useEffect(() => {
    if (!checkedStorage || sessionLoading || hasCompleted || visible) return;
    if (isE2eRuntime()) return;
    if (pathname === '/home' || pathname === '/') {
      setIsReplay(false);
      setVisible(true);
    }
  }, [checkedStorage, sessionLoading, hasCompleted, visible, pathname]);

  const completeOnboarding = useCallback(async () => {
    setVisible(false);
    setHasCompleted(true);
    setIsReplay(false);
    try {
      await AsyncStorage.multiSet([
        [ONBOARDING_COMPLETED_KEY, '1'],
        [LAST_SEEN_APP_VERSION_KEY, getCurrentAppVersion()],
      ]);
    } catch {
      // Best-effort persistence
    }
  }, []);

  const replayOnboarding = useCallback(() => {
    setIsReplay(true);
    setVisible(true);
  }, []);

  const value = useMemo<OnboardingContextValue>(
    () => ({
      visible,
      isReplay,
      completeOnboarding,
      replayOnboarding,
    }),
    [visible, isReplay, completeOnboarding, replayOnboarding],
  );

  return <OnboardingContext.Provider value={value}>{children}</OnboardingContext.Provider>;
}

export function useOnboarding(): OnboardingContextValue {
  return useContext(OnboardingContext);
}
