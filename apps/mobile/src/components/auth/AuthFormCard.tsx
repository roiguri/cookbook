import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fontStyles, spacing, typeScale } from '@/theme';
import { Card } from '@/components/ui';
import { ForgotPasswordForm } from './ForgotPasswordForm';
import { LoginForm } from './LoginForm';
import { SignupForm } from './SignupForm';

export type AuthViewMode = 'login' | 'signup' | 'forgot';

export interface AuthFormCardProps {
  authView: AuthViewMode;
  onChangeAuthView: (next: AuthViewMode) => void;
  onSuccess: () => void;
  cardTestID?: string;
  loginTabTestID?: string;
  signupTabTestID?: string;
}

/**
 * Shared Login / Signup / Forgot Password card with clean underline tabs,
 * used identically in the signed-out Profile tab (`more.tsx`) and `/auth`.
 */
export function AuthFormCard({
  authView,
  onChangeAuthView,
  onSuccess,
  cardTestID,
  loginTabTestID = 'auth-tab-login',
  signupTabTestID = 'auth-tab-signup',
}: AuthFormCardProps) {
  return (
    <Card testID={cardTestID} style={styles.card}>
      {authView !== 'forgot' ? (
        <View style={styles.tabsBar} accessibilityRole="tablist">
          <Pressable
            testID={loginTabTestID}
            accessibilityRole="tab"
            accessibilityState={{ selected: authView === 'login' }}
            onPress={() => onChangeAuthView('login')}
            style={({ pressed }) => [styles.tab, pressed && styles.tabPressed]}
          >
            <Text
              style={[styles.tabLabel, authView === 'login' && styles.tabLabelActive]}
              maxFontSizeMultiplier={1.2}
            >
              התחברות
            </Text>
            {authView === 'login' ? <View style={styles.tabIndicator} /> : null}
          </Pressable>

          <Pressable
            testID={signupTabTestID}
            accessibilityRole="tab"
            accessibilityState={{ selected: authView === 'signup' }}
            onPress={() => onChangeAuthView('signup')}
            style={({ pressed }) => [styles.tab, pressed && styles.tabPressed]}
          >
            <Text
              style={[styles.tabLabel, authView === 'signup' && styles.tabLabelActive]}
              maxFontSizeMultiplier={1.2}
            >
              הרשמה
            </Text>
            {authView === 'signup' ? <View style={styles.tabIndicator} /> : null}
          </Pressable>
        </View>
      ) : null}

      <View style={styles.body}>
        {authView === 'login' ? (
          <LoginForm onSuccess={onSuccess} onForgotPress={() => onChangeAuthView('forgot')} />
        ) : null}

        {authView === 'signup' ? <SignupForm onSuccess={onSuccess} /> : null}

        {authView === 'forgot' ? (
          <ForgotPasswordForm onBack={() => onChangeAuthView('login')} />
        ) : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 0,
    overflow: 'hidden',
    backgroundColor: colors.surface1,
  },
  tabsBar: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 46,
    paddingVertical: 12,
    position: 'relative',
  },
  tabPressed: {
    opacity: 0.72,
  },
  tabLabel: {
    fontSize: typeScale.step0,
    ...fontStyles.bodyMedium,
    color: colors.ink3,
    includeFontPadding: false,
  },
  tabLabelActive: {
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
  },
  tabIndicator: {
    position: 'absolute',
    bottom: 0,
    left: spacing.lg,
    right: spacing.lg,
    height: 2.5,
    borderRadius: 2,
    backgroundColor: colors.primary,
  },
  body: {
    padding: spacing.lg,
  },
});
