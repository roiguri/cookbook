import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { isBuiltAvatarUrl } from '@cookbook/core/avatar/avatar-url';
import { colors, fontStyles, radii, shadows, spacing, statusColors, typeScale } from '@/theme';
import { Badge, Button, Card, PressableScale, type BadgeTone } from '@/components/ui';
import { useNavBadges } from '@/context/NavBadgesContext';
import { useSession } from '@/context/SessionContext';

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
  subtitle: string;
  badgeLabel?: string;
  badgeTone?: BadgeTone;
  accentTone?: 'default' | 'manager';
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
  showDivider = false,
  onPress,
}: HubMenuRowProps) {
  const isManagerAccent = accentTone === 'manager';

  return (
    <PressableScale
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={[styles.menuRow, showDivider && styles.menuRowDivider]}
    >
      <View style={[styles.menuIconWrap, isManagerAccent && styles.menuIconWrapManager]}>
        <Ionicons
          name={icon}
          size={20}
          color={isManagerAccent ? colors.secondary : colors.primaryDark}
        />
      </View>

      <View style={styles.menuTextCol}>
        <Text style={styles.menuTitle} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.menuSubtitle} numberOfLines={2}>
          {subtitle}
        </Text>
      </View>

      {badgeLabel ? <Badge label={badgeLabel} tone={badgeTone} /> : null}

      <Ionicons name="chevron-back" size={18} color={colors.ink3} />
    </PressableScale>
  );
}

export default function MoreScreen() {
  const { user, profile, role, isAuthenticated, isApproved, isManager, refreshProfile } =
    useSession();
  const { activeMealCount, pendingReviewCount, refreshManagerCounts } = useNavBadges();
  const insets = useSafeAreaInsets();
  const [refreshing, setRefreshing] = useState(false);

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

  const displayName = profile?.fullName || user?.displayName || 'משתמש';
  const email = user?.email || profile?.email || '';
  const initial = displayName.trim() ? displayName.trim().charAt(0).toUpperCase() : 'ש';
  const avatarUrl = profile?.avatarUrl || null;
  const builtAvatar = isBuiltAvatarUrl(avatarUrl);
  const roleTone: BadgeTone =
    role === 'manager' ? 'primary' : role === 'approved' ? 'success' : 'neutral';

  return (
    <ScrollView
      testID="more-screen"
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        { paddingTop: Math.max(insets.top, spacing.md) + spacing.sm },
      ]}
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
      {/* Account Summary / Guest Invitation */}
      {isAuthenticated && user ? (
        <PressableScale
          variant="card"
          testID="more-profile-card"
          accessibilityRole="button"
          accessibilityLabel="הפרופיל שלי"
          onPress={() => router.push('/auth')}
          style={[styles.profileCard, shadows.level1]}
        >
          <View style={[styles.avatarWrap, builtAvatar && styles.avatarBuiltRing]}>
            {avatarUrl ? (
              <Image
                source={{ uri: avatarUrl }}
                style={styles.avatarImage}
                contentFit={builtAvatar ? 'contain' : 'cover'}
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
        </PressableScale>
      ) : (
        <Card testID="more-guest-card" style={styles.guestCard}>
          <View style={styles.guestTop}>
            <View style={styles.guestIconCircle}>
              <Ionicons name="person-outline" size={24} color={colors.primaryDark} />
            </View>
            <View style={styles.guestTextCol}>
              <Text style={styles.guestTitle}>התחברו לספר המשפחתי</Text>
              <Text style={styles.guestSubtitle}>
                שמרו מתכונים מועדפים, תכננו את הארוחה שלכם והציעו מתכונים חדשים למשפחה.
              </Text>
            </View>
          </View>
          <Button
            label="התחברות / הרשמה"
            variant="primary"
            fullWidth
            onPress={() => router.push('/auth')}
          />
        </Card>
      )}

      {/* Kitchen Tools Section */}
      <View style={styles.section}>
        <Text style={styles.sectionHeading}>במטבח</Text>
        <Card style={styles.groupCard}>
          {isAuthenticated ? (
            <HubMenuRow
              testID="more-my-meal-row"
              icon="restaurant-outline"
              title="הארוחה שלי"
              subtitle="תכנון ארוחה ורשימת מצרכים"
              badgeLabel={activeMealCount > 0 ? `${activeMealCount} מתכונים` : undefined}
              badgeTone="success"
              showDivider
              onPress={() => router.push('/my-meal')}
            />
          ) : null}

          <HubMenuRow
            testID="more-propose-row"
            icon="add-circle-outline"
            title={isApproved ? 'מתכון חדש' : 'הצעת מתכון לספר'}
            subtitle={
              isApproved
                ? 'כתיבה ידנית או ייבוא AI מקישור ותמונה'
                : 'שלחו מתכון להוספה לספר המשפחתי'
            }
            showDivider={isAuthenticated && isApproved}
            onPress={() => router.push('/propose-recipe')}
          />

          {isAuthenticated && isApproved ? (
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
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.surface0,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.xl,
    paddingBottom: spacing['2xl'],
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface1,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: spacing.lg,
  },
  avatarWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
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
    width: 48,
    height: 48,
    borderRadius: 24,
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
  guestCard: {
    gap: spacing.md,
    backgroundColor: colors.surface1,
  },
  guestTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  guestIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  guestTextCol: {
    flex: 1,
    gap: 4,
  },
  guestTitle: {
    fontSize: typeScale.step1,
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
  groupCard: {
    padding: 0,
    overflow: 'hidden',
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
  menuIconWrapManager: {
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
  menuSubtitle: {
    fontSize: 12.5,
    ...fontStyles.body,
    color: colors.ink3,
    textAlign: 'left',
    lineHeight: 18,
  },
});
