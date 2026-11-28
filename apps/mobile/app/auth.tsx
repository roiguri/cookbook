import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useNavigation } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fontStyles, spacing, typeScale } from '@/theme';
import { StackHeader } from '@/components/ui';
import { useKeyboardVisible } from '@/hooks/useKeyboardVisible';
import { useSession } from '@/context/SessionContext';
import { AuthFormCard, type AuthViewMode } from '@/components/auth/AuthFormCard';
import { UserProfileSheet } from '@/components/auth/UserProfileSheet';
import { AvatarUnsavedDialog } from '@/components/auth/avatar-builder/AvatarUnsavedDialog';

export default function AuthScreen() {
  const insets = useSafeAreaInsets();
  const keyboardVisible = useKeyboardVisible();
  const navigation = useNavigation();
  const { isAuthenticated } = useSession();
  const [authView, setAuthView] = useState<AuthViewMode>('login');
  const [avatarDirty, setAvatarDirty] = useState(false);
  const avatarDirtyRef = useRef(false);
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);
  const [isClosing, setIsClosing] = useState(false);

  const handleAvatarDirtyChange = useCallback((dirty: boolean) => {
    avatarDirtyRef.current = dirty;
    setAvatarDirty(dirty);
  }, []);

  const closeImmediately = useCallback(() => {
    avatarDirtyRef.current = false;
    setAvatarDirty(false);
    setConfirmCloseOpen(false);
    setIsClosing(true);
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/home');
    }
  }, []);

  const handleBack = useCallback(() => {
    if (isAuthenticated && (avatarDirty || avatarDirtyRef.current)) {
      setConfirmCloseOpen(true);
      return;
    }
    closeImmediately();
  }, [isAuthenticated, avatarDirty, closeImmediately]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (isAuthenticated && avatarDirtyRef.current) {
        setConfirmCloseOpen(true);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [isAuthenticated]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', (e: any) => {
      if (!isAuthenticated || !avatarDirtyRef.current) return;
      e.preventDefault();
      setConfirmCloseOpen(true);
    });
    return unsubscribe;
  }, [navigation, isAuthenticated]);

  if (isClosing) {
    return null;
  }

  const headerTitle = isAuthenticated ? 'הפרופיל שלי' : authView === 'forgot' ? 'איפוס סיסמה' : '';

  return (
    <View testID="auth-modal" style={styles.screen}>
      <StackHeader title={headerTitle} backTestID="auth-close-btn" onBack={handleBack} />

      <KeyboardAvoidingView
        behavior="padding"
        enabled={Platform.OS === 'ios' || keyboardVisible}
        style={styles.body}
      >
        {isAuthenticated ? (
          <UserProfileSheet
            onRequestClose={closeImmediately}
            onAvatarDirtyChange={handleAvatarDirtyChange}
          />
        ) : (
          <ScrollView
            contentContainerStyle={[
              styles.guestContent,
              { paddingBottom: Math.max(insets.bottom, spacing.xl) },
            ]}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            showsVerticalScrollIndicator={false}
          >
            {authView !== 'forgot' ? (
              <View style={styles.guestIntro}>
                <Text style={styles.guestHeading}>ברוכים הבאים לספר המשפחתי</Text>
                <Text style={styles.guestSubtitle}>
                  שמרו מתכונים מועדפים, תכננו את הארוחה שלכם והציעו מתכונים חדשים למשפחה.
                </Text>
              </View>
            ) : null}

            <AuthFormCard
              authView={authView}
              onChangeAuthView={setAuthView}
              onSuccess={handleBack}
            />
          </ScrollView>
        )}
      </KeyboardAvoidingView>

      <AvatarUnsavedDialog
        visible={confirmCloseOpen}
        onKeepEditing={() => setConfirmCloseOpen(false)}
        onDiscard={closeImmediately}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.surface0,
  },
  body: {
    flex: 1,
  },
  guestContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.md,
  },
  guestIntro: {
    gap: spacing.xs,
    paddingHorizontal: spacing.xs,
  },
  guestHeading: {
    fontSize: typeScale.step2,
    ...fontStyles.heading,
    color: colors.ink,
    textAlign: 'left',
  },
  guestSubtitle: {
    fontSize: typeScale.stepMinus1,
    ...fontStyles.body,
    color: colors.ink2,
    lineHeight: 20,
    textAlign: 'left',
  },
});
