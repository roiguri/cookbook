import React, { useEffect, useRef, useState } from 'react';
import { Animated, I18nManager, Image, View, StyleSheet } from 'react-native';
import { useFonts } from 'expo-font';
import { Stack, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { colors } from '@/theme';
import { APP_VARIANT } from '@/services/dtu-health-service';
import { initTelemetry } from '@/services/logger';
import { ToastProvider } from '@/components/ui';
import { PushForegroundBanner } from '@/components/ui/PushForegroundBanner';
import { BootSplashProvider, useBootSplash } from '@/context/BootSplashContext';
import { ImportJobsProvider } from '@/context/ImportJobsContext';
import { NavBadgesProvider } from '@/context/NavBadgesContext';
import { OnboardingProvider, useOnboarding } from '@/context/OnboardingContext';
import { SessionProvider, useSession } from '@/context/SessionContext';
import { OnboardingModal } from '@/components/onboarding/OnboardingModal';
import { EasterEggProvider } from '@/context/EasterEggContext';
import { useDeepLinks } from '@/hooks/useDeepLinks';
import { usePushNotifications } from '@/hooks/usePushNotifications';
import { registerSuggestEditModalRenderer } from '@/components/recipe-detail';
import { SuggestEditModal } from '@/components/recipe-form';

// Hold the native splash screen until auth session + onboarding check settle
// so neither Home nor Onboarding flashes an unauthenticated state on cold start.
SplashScreen.preventAutoHideAsync().catch(() => {});
SplashScreen.setOptions({ duration: 220, fade: true });

const SPLASH_FAILSAFE_MS = 3000;

const SPLASH_LOGO_BY_VARIANT = {
  staging: require('../assets/icons/staging/wooden-spoon-512.png'),
  production: require('../assets/icons/prod/wooden-spoon-512.png'),
  e2e: require('../assets/icons/dev/wooden-spoon-512.png'),
} as const;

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
  const pathname = usePathname();
  const { loading: sessionLoading } = useSession();
  const { ready: onboardingReady, visible: onboardingVisible } = useOnboarding();
  const { homeReady } = useBootSplash();
  const { foregroundNotification, pressForegroundNotification, dismissForegroundNotification } =
    usePushNotifications();

  const splashHiddenRef = useRef(false);
  const [overlayDone, setOverlayDone] = useState(APP_VARIANT === 'e2e');
  const overlayOpacity = useRef(new Animated.Value(1)).current;

  const revealAppOnce = () => {
    if (splashHiddenRef.current) return;
    splashHiddenRef.current = true;
    SplashScreen.hideAsync().catch(() => {});
    if (APP_VARIANT === 'e2e') {
      setOverlayDone(true);
      return;
    }
    Animated.timing(overlayOpacity, {
      toValue: 0,
      duration: 200,
      useNativeDriver: true,
    }).start(() => {
      setOverlayDone(true);
    });
  };

  // Failsafe: never trap the user on the splash screen if offline / network stalls
  useEffect(() => {
    const timer = setTimeout(revealAppOnce, SPLASH_FAILSAFE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Wait until index.tsx finishes redirecting away from '/' and either:
  // - Home has loaded its initial recipe strips, or
  // - Onboarding Slide 1 is open, or
  // - A deep-link destination route (non-Home) has mounted.
  const routeReady = pathname !== '/' && (pathname !== '/home' || homeReady || onboardingVisible);

  useEffect(() => {
    if (!fontsReady || sessionLoading || !onboardingReady || !routeReady) return;
    // Wait one animation frame so the hydrated UI is committed before fading out the splash
    const raf = requestAnimationFrame(revealAppOnce);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fontsReady, sessionLoading, onboardingReady, routeReady]);

  return (
    <>
      {!overlayDone ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.splashOverlay, { opacity: overlayOpacity }]}
        >
          <Image
            source={SPLASH_LOGO_BY_VARIANT[APP_VARIANT] || SPLASH_LOGO_BY_VARIANT.production}
            style={styles.splashLogo}
            resizeMode="contain"
          />
        </Animated.View>
      ) : null}
      <PushForegroundBanner
        notification={foregroundNotification}
        onPress={pressForegroundNotification}
        onDismiss={dismissForegroundNotification}
      />
    </>
  );
}

// Cold-start Hebrew RTL lock (INV-P0-09): MUST execute before first render
if (!I18nManager.isRTL) {
  I18nManager.allowRTL(true);
  I18nManager.forceRTL(true);
}

initTelemetry();

export default function RootLayout() {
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
            <BootSplashProvider>
              <SessionProvider>
                <ImportJobsProvider>
                  <NavBadgesProvider>
                    <OnboardingProvider>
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
                          <Stack.Screen
                            name="games"
                            options={{
                              animation: 'none',
                            }}
                          />
                        </Stack>
                      </EasterEggProvider>
                      <OnboardingModal />
                      <AppLifecycleBridge fontsReady={fontsReady} />
                    </OnboardingProvider>
                  </NavBadgesProvider>
                </ImportJobsProvider>
              </SessionProvider>
            </BootSplashProvider>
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
  splashOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.surface0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
  },
  splashLogo: {
    width: 160,
    height: 160,
  },
});
