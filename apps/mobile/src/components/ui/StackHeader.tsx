import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontFamilies, radii, spacing, typeScale } from '@/theme';
import { PressableScale } from './PressableScale';

export interface StackHeaderProps {
  title?: string;
  subtitle?: string;
  titleTestID?: string;
  backTestID?: string;
  onBack?: () => void;
  endAction?: React.ReactNode;
}

/**
 * Single contextual top header for pushed stack screens (`my-meal`, `grandmas-cooking`,
 * `dashboard`, `propose-recipe`), replacing the global `AppHeader` + nested screen header stack.
 */
export function StackHeader({
  title,
  subtitle,
  titleTestID,
  backTestID,
  onBack,
  endAction,
}: StackHeaderProps) {
  const insets = useSafeAreaInsets();

  const handleBack = () => {
    if (onBack) {
      onBack();
      return;
    }
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/home');
    }
  };

  return (
    <View style={[styles.wrapper, { paddingTop: Math.max(insets.top, 8) }]}>
      <View style={styles.bar}>
        <PressableScale
          variant="icon"
          testID={backTestID || 'stack-back-btn'}
          accessibilityRole="button"
          accessibilityLabel="חזרה"
          hitSlop={4}
          onPress={handleBack}
          style={styles.backBtn}
        >
          <Ionicons name="chevron-forward" size={22} color={colors.ink} />
        </PressableScale>

        <View style={styles.textCol}>
          {title ? (
            <Text
              testID={titleTestID}
              style={styles.title}
              numberOfLines={1}
              maxFontSizeMultiplier={1.25}
            >
              {title}
            </Text>
          ) : null}
          {subtitle ? (
            <Text style={styles.subtitle} numberOfLines={1} maxFontSizeMultiplier={1.25}>
              {subtitle}
            </Text>
          ) : null}
        </View>

        {endAction ? <View style={styles.endAction}>{endAction}</View> : null}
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
    paddingBottom: spacing.xs,
  },
  bar: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: radii.pill,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  textCol: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  title: {
    fontSize: typeScale.step1,
    fontFamily: fontFamilies.heading,
    color: colors.ink,
    textAlign: 'left',
    includeFontPadding: false,
  },
  subtitle: {
    fontSize: 12,
    fontFamily: fontFamilies.body,
    color: colors.ink3,
    textAlign: 'left',
    includeFontPadding: false,
  },
  endAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flexShrink: 0,
  },
});
