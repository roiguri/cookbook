import React, { useEffect } from 'react';
import { I18nManager, View, StyleSheet } from 'react-native';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { colors } from '@/theme';
import { initTelemetry } from '@/services/logger';
import { ToastProvider } from '@/components/ui';
import { PushForegroundBanner } from '@/components/ui/PushForegroundBanner';
import { ImportJobsProvider } from '@/context/ImportJobsContext';
import { NavBadgesProvider } from '@/context/NavBadgesContext';
import { OnboardingProvider } from '@/context/OnboardingContext';
import { SessionProvider } from '@/context/SessionContext';
import { OnboardingModal } from '@/components/onboarding/OnboardingModal';
import { EasterEggProvider } from '@/context/EasterEggContext';
import { useDeepLinks } from '@/hooks/useDeepLinks';
import { usePushNotifications } from '@/hooks/usePushNotifications';
import { registerSuggestEditModalRenderer } from '@/components/recipe-detail';
import { SuggestEditModal } from '@/components/recipe-form';

registerSuggestEditModalRenderer(({ visible, recipeId, onClose, onSubmitted }) => (
  <SuggestEditModal
    visible={visible}
    recipeId={recipeId}
    onClose={onClose}
    onSubmitted={onSubmitted}
  />
));

function AppLifecycleBridge() {
  useDeepLinks();
  const { foregroundNotification, pressForegroundNotification, dismissForegroundNotification } =
    usePushNotifications();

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

export default function RootLayout() {
  // Load bundled editorial display font non-blockingly (48KB local TTF, ~20ms, zero splash gate)
  useFonts({
    Karantina_700Bold: require('../assets/fonts/Karantina-Bold.ttf'),
  });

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
                    <AppLifecycleBridge />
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
