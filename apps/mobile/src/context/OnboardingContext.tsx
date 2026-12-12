import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { usePathname } from 'expo-router';
import { colors } from '@/theme';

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
  const pathname = usePathname();

  const [checkedStorage, setCheckedStorage] = useState(false);
  const [hasCompleted, setHasCompleted] = useState(true);
  const [visible, setVisible] = useState(false);
  const [isReplay, setIsReplay] = useState(false);

  // Read completion state immediately on boot
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const stored = await AsyncStorage.getItem(ONBOARDING_COMPLETED_KEY);
        if (!active) return;
        const completed = stored === '1';
        setHasCompleted(completed);
        if (!completed && !isE2eRuntime() && (pathname === '/' || pathname === '/home')) {
          setIsReplay(false);
          setVisible(true);
        }
      } catch {
        if (active) setHasCompleted(true);
      } finally {
        if (active) setCheckedStorage(true);
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Deep-link friendly fallback: if launched on a deep link, show intro next time user lands on Home
  useEffect(() => {
    if (!checkedStorage || hasCompleted || visible) return;
    if (isE2eRuntime()) return;
    if (pathname === '/home' || pathname === '/') {
      setIsReplay(false);
      setVisible(true);
    }
  }, [checkedStorage, hasCompleted, visible, pathname]);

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

  const showBootVeil =
    !checkedStorage && !isE2eRuntime() && (pathname === '/' || pathname === '/home');

  return (
    <OnboardingContext.Provider value={value}>
      {children}
      {showBootVeil ? <View style={styles.bootVeil} /> : null}
    </OnboardingContext.Provider>
  );
}

const styles = StyleSheet.create({
  bootVeil: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.surface0,
    zIndex: 999,
  },
});

export function useOnboarding(): OnboardingContextValue {
  return useContext(OnboardingContext);
}
