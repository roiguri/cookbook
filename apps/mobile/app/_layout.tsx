import React, { useEffect, useRef } from 'react';
import { I18nManager, View, StyleSheet } from 'react-native';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { colors } from '@/theme';
import { initTelemetry, wrapRootWithSentry } from '@/services/logger';
import { ToastProvider } from '@/components/ui';
import { PushForegroundBanner } from '@/components/ui/PushForegroundBanner';
import { ImportJobsProvider } from '@/context/ImportJobsContext';
import { NavBadgesProvider } from '@/context/NavBadgesContext';
import { OnboardingProvider, useOnboarding } from '@/context/OnboardingContext';
import { WhatsNewProvider } from '@/context/WhatsNewContext';
import { SessionProvider, useSession } from '@/context/SessionContext';
import { OnboardingModal } from '@/components/onboarding/OnboardingModal';
import { WhatsNewModal } from '@/components/tips/WhatsNewModal';
import { EasterEggProvider } from '@/context/EasterEggContext';
import { CookTimerProvider } from '@/context/CookTimerContext';
import {
  CookTimerFloatingPill,
  CookTimerRingingOverlay,
  CookTimerSheet,
} from '@/components/timers';
import { useDeepLinks } from '@/hooks/useDeepLinks';
import { usePushNotifications } from '@/hooks/usePushNotifications';
import { registerSuggestEditModalRenderer } from '@/components/recipe-detail';
import { SuggestEditModal } from '@/components/recipe-form';

// Initialize zero-PII Sentry native & JS crash reporting before first render (staging/production only).
initTelemetry();

// Hold the native splash screen until auth session + onboarding check settle
// so neither Home nor Onboarding flashes an unauthenticated state on cold start.
SplashScreen.preventAutoHideAsync().catch(() => {});
SplashScreen.setOptions({ duration: 220, fade: true });

const SPLASH_FAILSAFE_MS = 3000;

registerSuggestEditModalRenderer(({ visible, recipeId, onClose, onSubmitted }) => (
  <SuggestEditModal
    visible={visible}
    recipeId={recipeId}
    onClose={onClose}
    onSubmitted={onSubmitted}
  />
));

function AppLifecycleBridge({ fontsReady }: { fontsReady: boolean }) {
  useDeepLinks();
  const { loading: sessionLoading } = useSession();
  const { ready: onboardingReady } = useOnboarding();
  const { foregroundNotification, pressForegroundNotification, dismissForegroundNotification } =
    usePushNotifications();

  const splashHiddenRef = useRef(false);

  const hideSplashOnce = () => {
    if (splashHiddenRef.current) return;
    splashHiddenRef.current = true;
    SplashScreen.hideAsync().catch(() => {});
  };

  // Failsafe: never trap the user on the splash screen if offline / network stalls
  useEffect(() => {
    const timer = setTimeout(hideSplashOnce, SPLASH_FAILSAFE_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!fontsReady || sessionLoading || !onboardingReady) return;
    // Wait one animation frame so the hydrated UI (Home or Onboarding Slide 1) is painted first
    const raf = requestAnimationFrame(hideSplashOnce);
    return () => cancelAnimationFrame(raf);
  }, [fontsReady, sessionLoading, onboardingReady]);

  return (
    <PushForegroundBanner
      notification={foregroundNotification}
      onPress={pressForegroundNotification}
      onDismiss={dismissForegroundNotification}
    />
  );
}

// Cold-start Hebrew RTL lock (INV-P0-09): MUST execute before first render
if (!I18nManager.isRTL) {
  I18nManager.allowRTL(true);
  I18nManager.forceRTL(true);
}

initTelemetry();

function RootLayout() {
  // Load bundled editorial display font (48KB local TTF, ~20ms)
  const [fontsLoaded, fontError] = useFonts({
    Karantina_700Bold: require('../assets/fonts/Karantina-Bold.ttf'),
  });
  const fontsReady = fontsLoaded || Boolean(fontError);

  useEffect(() => {
    I18nManager.allowRTL(true);
    I18nManager.forceRTL(true);
  }, []);

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <View testID="app-root" collapsable={false} style={styles.root}>
          <StatusBar style="dark" />
          <ToastProvider>
            <SessionProvider>
              <ImportJobsProvider>
                <NavBadgesProvider>
                  <OnboardingProvider>
                    <WhatsNewProvider>
                      <CookTimerProvider>
                        <EasterEggProvider>
                          <Stack
                            screenOptions={{
                              headerShown: false,
                              contentStyle: { backgroundColor: colors.surface0 },
                            }}
                          >
                            <Stack.Screen name="index" />
                            <Stack.Screen name="(tabs)" />
                            <Stack.Screen name="my-meal" />
                            <Stack.Screen name="grandmas-cooking" />
                            <Stack.Screen name="dashboard" />
                            <Stack.Screen name="propose-recipe" />
                            <Stack.Screen name="auth" />
                            <Stack.Screen name="recipe/[id]" />
                            <Stack.Screen name="widget-config" />
                            <Stack.Screen name="random-recipe" />
                            <Stack.Screen name="tips" />
                            <Stack.Screen name="tip-guide" />
                            <Stack.Screen
                              name="games"
                              options={{
                                animation: 'none',
                              }}
                            />
                          </Stack>
                        </EasterEggProvider>
                        <CookTimerFloatingPill />
                        <CookTimerSheet />
                        <CookTimerRingingOverlay />
                      </CookTimerProvider>
                      <OnboardingModal />
                      <WhatsNewModal />
                      <AppLifecycleBridge fontsReady={fontsReady} />
                    </WhatsNewProvider>
                  </OnboardingProvider>
                </NavBadgesProvider>
              </ImportJobsProvider>
            </SessionProvider>
          </ToastProvider>
        </View>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.surface0,
  },
});

export default wrapRootWithSentry(RootLayout);
