import React, { useCallback, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { isBuiltAvatarUrl } from '@cookbook/core/avatar/avatar-url';
import { colors, fontStyles, radii, spacing, statusColors, typeScale } from '@/theme';
import { Badge, Card, Chip, ConfirmDialog, useToast, type BadgeTone } from '@/components/ui';
import { ForgotPasswordForm } from '@/components/auth/ForgotPasswordForm';
import { LoginForm } from '@/components/auth/LoginForm';
import { SignupForm } from '@/components/auth/SignupForm';
import { useKeyboardVisible } from '@/hooks/useKeyboardVisible';
import { useNavBadges } from '@/context/NavBadgesContext';
import { useSession } from '@/context/SessionContext';
import { AuthService } from '@/services/auth/auth-service';
import { captureError } from '@/services/logger';

const ROLE_LABELS: Record<string, string> = {
  manager: 'מנהל',
  approved: 'מאושר',
  user: 'משתמש',
  guest: 'אורח',
};

interface HubMenuRowProps {
  testID: string;
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle?: string;
  badgeLabel?: string;
  badgeTone?: BadgeTone;
  accentTone?: 'default' | 'manager' | 'danger';
  showChevron?: boolean;
  showDivider?: boolean;
  onPress: () => void;
}

function HubMenuRow({
  testID,
  icon,
  title,
  subtitle,
  badgeLabel,
  badgeTone = 'neutral',
  accentTone = 'default',
  showChevron = true,
  showDivider = false,
  onPress,
}: HubMenuRowProps) {
  const isDangerAccent = accentTone === 'manager' || accentTone === 'danger';

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => [
        styles.menuRow,
        showDivider && styles.menuRowDivider,
        pressed && styles.rowPressed,
      ]}
    >
      <View style={[styles.menuIconWrap, isDangerAccent && styles.menuIconWrapDanger]}>
        <Ionicons
          name={icon}
          size={20}
          color={isDangerAccent ? colors.secondary : colors.primaryDark}
        />
      </View>

      <View style={styles.menuTextCol}>
        <Text
          style={[styles.menuTitle, accentTone === 'danger' && styles.menuTitleDanger]}
          numberOfLines={1}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.menuSubtitle} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>

      {badgeLabel ? <Badge label={badgeLabel} tone={badgeTone} /> : null}

      {showChevron ? <Ionicons name="chevron-back" size={18} color={colors.ink3} /> : null}
    </Pressable>
  );
}

export default function MoreScreen() {
  const { user, profile, role, isAuthenticated, isApproved, isManager, refreshProfile } =
    useSession();
  const { activeMealCount, pendingReviewCount, refreshManagerCounts } = useNavBadges();
  const { showToast } = useToast();
  const keyboardVisible = useKeyboardVisible();
  const insets = useSafeAreaInsets();

  const [refreshing, setRefreshing] = useState(false);
  const [authView, setAuthView] = useState<'login' | 'signup' | 'forgot'>('login');
  const [signOutDialogVisible, setSignOutDialogVisible] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (isManager) {
        void refreshManagerCounts();
      }
    }, [isManager, refreshManagerCounts]),
  );

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        isAuthenticated ? refreshProfile() : Promise.resolve(),
        isManager ? refreshManagerCounts() : Promise.resolve(),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [isAuthenticated, isManager, refreshProfile, refreshManagerCounts]);

  const handleConfirmSignOut = useCallback(async () => {
    setSigningOut(true);
    try {
      await AuthService.signOut();
      setSignOutDialogVisible(false);
      setAuthView('login');
      showToast('התנתקתם מהחשבון', 'info');
    } catch (err) {
      captureError(err, { service: 'more', op: 'signOut' });
      showToast('לא ניתן להתנתק כרגע. נסו שוב.', 'error');
    } finally {
      setSigningOut(false);
    }
  }, [showToast]);

  const topPadding = Math.max(insets.top, spacing.md) + spacing.sm;

  // Signed-out Guest View: inline Login / Signup / Forgot Password
  if (!isAuthenticated || !user) {
    const guestHeading =
      authView === 'forgot'
        ? 'איפוס סיסמה'
        : authView === 'signup'
          ? 'הרשמה לספר המשפחתי'
          : 'התחברות לספר המשפחתי';

    return (
      <KeyboardAvoidingView
        behavior="padding"
        enabled={Platform.OS === 'ios' || keyboardVisible}
        style={styles.screen}
      >
        <ScrollView
          testID="more-screen"
          style={styles.screen}
          contentContainerStyle={[styles.guestScrollContent, { paddingTop: topPadding }]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.guestIntro}>
            <Text style={styles.guestHeading}>{guestHeading}</Text>
            {authView !== 'forgot' ? (
              <Text style={styles.guestSubtitle}>
                שמרו מתכונים מועדפים, תכננו את הארוחה שלכם והציעו מתכונים חדשים למשפחה.
              </Text>
            ) : null}
          </View>

          <Card testID="more-guest-card" style={styles.guestAuthCard}>
            {authView !== 'forgot' ? (
              <View style={styles.authTabsRow}>
                <Chip
                  testID="more-auth-tab-login"
                  label="התחברות"
                  selected={authView === 'login'}
                  onPress={() => setAuthView('login')}
                />
                <Chip
                  testID="more-auth-tab-signup"
                  label="הרשמה"
                  selected={authView === 'signup'}
                  onPress={() => setAuthView('signup')}
                />
              </View>
            ) : null}

            {authView === 'login' ? (
              <LoginForm
                onSuccess={() => setAuthView('login')}
                onForgotPress={() => setAuthView('forgot')}
              />
            ) : null}

            {authView === 'signup' ? <SignupForm onSuccess={() => setAuthView('login')} /> : null}

            {authView === 'forgot' ? (
              <ForgotPasswordForm onBack={() => setAuthView('login')} />
            ) : null}
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }

  // Signed-in Profile Hub
  const displayName = profile?.fullName || user.displayName || 'משתמש';
  const email = user.email || profile?.email || '';
  const initial = displayName.trim() ? displayName.trim().charAt(0).toUpperCase() : 'ש';
  const avatarUrl = profile?.avatarUrl || null;
  const builtAvatar = isBuiltAvatarUrl(avatarUrl);
  const roleTone: BadgeTone =
    role === 'manager' ? 'primary' : role === 'approved' ? 'success' : 'neutral';

  return (
    <View style={styles.screen}>
      <ScrollView
        testID="more-screen"
        style={styles.screen}
        contentContainerStyle={[styles.content, { paddingTop: topPadding }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              void handleRefresh();
            }}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        {/* Account Profile Card */}
        <Card style={styles.groupCard}>
          <Pressable
            testID="more-profile-card"
            accessibilityRole="button"
            accessibilityLabel="הפרופיל שלי"
            onPress={() => router.push('/auth')}
            style={({ pressed }) => [styles.profileCard, pressed && styles.rowPressed]}
          >
            <View style={[styles.avatarWrap, builtAvatar && styles.avatarBuiltRing]}>
              {avatarUrl ? (
                <Image
                  source={{ uri: avatarUrl }}
                  style={styles.avatarImage}
                  contentFit={builtAvatar ? 'contain' : 'cover'}
                  cachePolicy="memory-disk"
                />
              ) : (
                <Text style={styles.avatarInitial} allowFontScaling={false}>
                  {initial}
                </Text>
              )}
            </View>

            <View style={styles.profileInfo}>
              <View style={styles.profileNameRow}>
                <Text style={styles.profileName} numberOfLines={1}>
                  {displayName}
                </Text>
                <Badge label={ROLE_LABELS[role] || 'משתמש'} tone={roleTone} />
              </View>
              {email ? (
                <Text style={styles.profileEmail} numberOfLines={1}>
                  {email}
                </Text>
              ) : null}
              <Text style={styles.profileHint}>עריכת פרופיל, אווטאר ואבטחה</Text>
            </View>

            <Ionicons name="chevron-back" size={18} color={colors.ink3} />
          </Pressable>
        </Card>

        {/* Kitchen Tools Section */}
        <View style={styles.section}>
          <Text style={styles.sectionHeading}>במטבח</Text>
          <Card style={styles.groupCard}>
            <HubMenuRow
              testID="more-my-meal-row"
              icon="restaurant-outline"
              title="הארוחה שלי"
              subtitle="תכנון ארוחה ורשימת מצרכים"
              badgeLabel={activeMealCount > 0 ? `${activeMealCount} מתכונים` : undefined}
              badgeTone="success"
              showDivider={isApproved}
              onPress={() => router.push('/my-meal')}
            />

            {isApproved ? (
              <HubMenuRow
                testID="tab-grandma"
                icon="book-outline"
                title="המטעמים של סבתא"
                subtitle="ספר המתכונים המשפחתי הסרוק"
                onPress={() => router.push('/grandmas-cooking')}
              />
            ) : null}
          </Card>
        </View>

        {/* Manager Section */}
        {isManager ? (
          <View style={styles.section}>
            <Text style={styles.sectionHeading}>ניהול</Text>
            <Card style={styles.groupCard}>
              <HubMenuRow
                testID="tab-dashboard"
                icon="shield-checkmark-outline"
                title="ממשק ניהול"
                subtitle="אישור מתכונים, עריכות, משתמשים ותמונות"
                badgeLabel={pendingReviewCount > 0 ? `${pendingReviewCount} ממתינים` : undefined}
                badgeTone="danger"
                accentTone="manager"
                onPress={() => router.push('/dashboard')}
              />
            </Card>
          </View>
        ) : null}

        {/* Sign Out */}
        <Card style={styles.groupCard}>
          <HubMenuRow
            testID="more-sign-out-row"
            icon="log-out-outline"
            title="התנתקות"
            accentTone="danger"
            showChevron={false}
            onPress={() => setSignOutDialogVisible(true)}
          />
        </Card>
      </ScrollView>

      <ConfirmDialog
        visible={signOutDialogVisible}
        title="התנתקות מהחשבון"
        message="בטוחים שתרצו להתנתק?"
        confirmLabel="התנתקות"
        cancelLabel="ביטול"
        destructive
        loading={signingOut}
        onConfirm={() => {
          void handleConfirmSignOut();
        }}
        onCancel={() => {
          if (!signingOut) setSignOutDialogVisible(false);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.surface0,
  },
  content: {
    paddingHorizontal: spacing.lg,
    gap: spacing.xl,
    paddingBottom: spacing['2xl'],
  },
  guestScrollContent: {
    paddingHorizontal: spacing.lg,
    gap: spacing.lg,
    paddingBottom: spacing['2xl'],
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
  guestAuthCard: {
    padding: spacing.lg,
    gap: spacing.md,
    backgroundColor: colors.surface1,
  },
  authTabsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  groupCard: {
    padding: 0,
    overflow: 'hidden',
  },
  rowPressed: {
    backgroundColor: colors.surface2,
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
  },
  avatarWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    flexShrink: 0,
  },
  avatarBuiltRing: {
    borderWidth: 2,
    borderColor: colors.primaryDark,
    backgroundColor: colors.surface1,
  },
  avatarImage: {
    width: 52,
    height: 52,
    borderRadius: 26,
  },
  avatarInitial: {
    color: colors.buttonColor,
    fontSize: typeScale.step2,
    ...fontStyles.bodyBold,
    includeFontPadding: false,
  },
  profileInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  profileNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  profileName: {
    fontSize: typeScale.step1,
    ...fontStyles.heading,
    color: colors.ink,
    textAlign: 'left',
    flexShrink: 1,
  },
  profileEmail: {
    fontSize: typeScale.stepMinus1,
    ...fontStyles.body,
    color: colors.ink3,
    textAlign: 'left',
  },
  profileHint: {
    fontSize: 12,
    ...fontStyles.bodyMedium,
    color: colors.primaryDark,
    textAlign: 'left',
    marginTop: 2,
  },
  section: {
    gap: spacing.sm,
  },
  sectionHeading: {
    fontSize: typeScale.stepMinus1,
    ...fontStyles.bodyBold,
    color: colors.ink3,
    textAlign: 'left',
    paddingHorizontal: spacing.xs,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 56,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  menuRowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  menuIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: statusColors.approvedBg,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  menuIconWrapDanger: {
    backgroundColor: statusColors.rejectedBg,
  },
  menuTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  menuTitle: {
    fontSize: typeScale.step0,
    ...fontStyles.bodyBold,
    color: colors.ink,
    textAlign: 'left',
    includeFontPadding: false,
  },
  menuTitleDanger: {
    color: colors.secondary,
  },
  menuSubtitle: {
    fontSize: 12.5,
    ...fontStyles.body,
    color: colors.ink3,
    textAlign: 'left',
    lineHeight: 18,
  },
});
