import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { isBuiltAvatarUrl } from '@cookbook/core/avatar/avatar-url';
import { colors, fontFamilies, radii, spacing, statusColors, typeScale } from '@/theme';
import { useSession } from '@/context/SessionContext';
import { useEasterEgg } from '@/context/EasterEggContext';
import { APP_VARIANT } from '@/services/dtu-health-service';
import { PressableScale } from './PressableScale';

const APP_LOGO_BY_VARIANT = {
  staging: require('../../../assets/icons/staging/wooden-spoon-512.png'),
  production: require('../../../assets/icons/prod/wooden-spoon-512.png'),
  e2e: require('../../../assets/icons/dev/wooden-spoon-512.png'),
} as const;

export function AppHeader() {
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const { user, profile, isApproved } = useSession();
  const { registerLogoTap, glowLevel } = useEasterEgg();
  const logoScale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.spring(logoScale, {
      toValue: glowLevel === 0 ? 1 : 1 + glowLevel * 0.06,
      useNativeDriver: true,
      bounciness: 10,
    }).start();
  }, [glowLevel, logoScale]);

  const displayName = profile?.fullName || user?.displayName || '';
  const initial = displayName.trim() ? displayName.trim().charAt(0).toUpperCase() : '';
  const avatarUrl = profile?.avatarUrl || null;
  const builtAvatar = isBuiltAvatarUrl(avatarUrl);

  return (
    <View style={[styles.wrapper, { paddingTop: Math.max(insets.top, 8) }]}>
      <View style={styles.bar}>
        {/* Brand Logo (Start edge = visual Right in RTL) */}
        <Pressable
          testID="brand-logo"
          onPress={() => {
            registerLogoTap();
            if (pathname !== '/home' && pathname !== '/') {
              router.navigate('/(tabs)/home');
            }
          }}
          style={styles.brandBtn}
          accessibilityRole="button"
          accessibilityLabel="ספר המתכונים"
        >
          <Animated.View
            style={[
              styles.logoWrap,
              glowLevel === 1 && styles.logoGlow1,
              glowLevel === 2 && styles.logoGlow2,
              glowLevel === 3 && styles.logoGlow3,
              { transform: [{ scale: logoScale }] },
            ]}
          >
            <Image
              source={APP_LOGO_BY_VARIANT[APP_VARIANT] || APP_LOGO_BY_VARIANT.staging}
              style={styles.logoMark}
              contentFit="contain"
            />
          </Animated.View>
          <Text style={styles.brandTitle} numberOfLines={1}>
            ספר המתכונים
          </Text>
        </Pressable>

        {/* Actions (End edge = visual Left in RTL) */}
        <View style={styles.actions}>
          {user ? (
            <>
              <PressableScale
                variant="icon"
                testID="header-add-recipe-btn"
                onPress={() => router.push('/propose-recipe')}
                accessibilityRole="button"
                accessibilityLabel={isApproved ? 'מתכון חדש' : 'הצעת מתכון'}
                hitSlop={4}
                style={styles.addBtn}
              >
                <Ionicons name="add" size={21} color={colors.primaryDark} />
              </PressableScale>

              <PressableScale
                variant="icon"
                testID="auth-open-btn"
                onPress={() => router.push('/auth')}
                accessibilityRole="button"
                accessibilityLabel="הפרופיל שלי"
                hitSlop={4}
                style={[
                  styles.avatarBtn,
                  styles.avatarSignedIn,
                  builtAvatar && styles.avatarBuiltRing,
                ]}
              >
                {avatarUrl ? (
                  <Image
                    source={{ uri: avatarUrl }}
                    style={styles.avatarImage}
                    contentFit={builtAvatar ? 'contain' : 'cover'}
                  />
                ) : (
                  <Text style={styles.avatarInitial} allowFontScaling={false}>
                    {initial || 'ש'}
                  </Text>
                )}
              </PressableScale>
            </>
          ) : (
            <PressableScale
              variant="icon"
              testID="auth-open-btn"
              onPress={() => router.push('/auth')}
              accessibilityRole="button"
              accessibilityLabel="התחברות"
              hitSlop={4}
              style={[styles.avatarBtn, styles.avatarGuest]}
            >
              <View style={styles.guestPill}>
                <Ionicons name="person-outline" size={15} color={colors.primaryDark} />
                <Text style={styles.guestLabel} maxFontSizeMultiplier={1.2}>
                  התחברות
                </Text>
              </View>
            </PressableScale>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    backgroundColor: colors.surface0,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    gap: spacing.sm,
  },
  brandBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexShrink: 1,
  },
  logoWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  logoGlow1: {
    borderColor: colors.primaryBright,
    backgroundColor: statusColors.approvedBg,
  },
  logoGlow2: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryBright,
  },
  logoGlow3: {
    borderColor: colors.caution,
    backgroundColor: colors.primaryBright,
  },
  logoMark: {
    width: 32,
    height: 32,
    borderRadius: 16,
  },
  brandTitle: {
    fontSize: typeScale.step1,
    fontFamily: fontFamilies.heading,
    color: colors.ink,
    textAlign: 'left',
    includeFontPadding: false,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  addBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarSignedIn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primary,
  },
  avatarBuiltRing: {
    borderWidth: 2,
    borderColor: colors.primaryDark,
    backgroundColor: colors.surface1,
  },
  avatarGuest: {
    minHeight: 38,
    paddingHorizontal: 14,
    borderRadius: radii.pill,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.primary,
    flexShrink: 0,
  },
  avatarImage: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  avatarInitial: {
    color: colors.buttonColor,
    fontSize: typeScale.step0,
    fontFamily: fontFamilies.bodyBold,
    includeFontPadding: false,
  },
  guestPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  guestLabel: {
    color: colors.primaryDark,
    fontSize: 13,
    fontFamily: fontFamilies.bodyBold,
    includeFontPadding: false,
  },
});
