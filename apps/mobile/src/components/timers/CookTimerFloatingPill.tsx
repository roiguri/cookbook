import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePathname } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { formatTimerCountdown } from '@cookbook/core/recipe-utils/step-timers';
import { getTimerRemainingMs, useCookTimers } from '@/context/CookTimerContext';
import { PressableScale } from '@/components/ui';
import { colors, fontStyles, radii, shadows, spacing } from '@/theme';

const TAB_ROUTES = new Set(['/', '/home', '/categories', '/recipes', '/my-recipes', '/more']);
const FAB_ROUTES = new Set(['/', '/home', '/categories', '/my-recipes']);

export function CookTimerFloatingPill() {
  const { timers, nowMs, openSheet } = useCookTimers();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();

  const hasRinging = timers.some((t) => t.status === 'ringing');
  const activeTimers = useMemo(
    () =>
      timers
        .filter((t) => t.status === 'running' || t.status === 'paused')
        .sort((a, b) => getTimerRemainingMs(a, nowMs) - getTimerRemainingMs(b, nowMs)),
    [timers, nowMs],
  );

  if (hasRinging || activeTimers.length === 0) return null;

  const primary = activeTimers[0];
  const extraCount = activeTimers.length - 1;
  const remaining = getTimerRemainingMs(primary, nowMs);
  const isPaused = primary.status === 'paused';
  const isTabScreen = TAB_ROUTES.has(pathname);
  const hasFab = FAB_ROUTES.has(pathname);
  const bottomOffset = Math.max(insets.bottom, spacing.md) + (isTabScreen ? 68 : 14);

  return (
    <View
      pointerEvents="box-none"
      style={[styles.host, { bottom: bottomOffset }, hasFab && styles.hostWithFab]}
    >
      <PressableScale
        testID="cook-timer-floating-pill"
        accessibilityRole="button"
        accessibilityLabel={`טיימר פעיל ${formatTimerCountdown(remaining)} ${primary.label}`}
        onPress={openSheet}
        style={[styles.pill, shadows.level3, isPaused && styles.pillPaused]}
      >
        <View style={[styles.dot, isPaused && styles.dotPaused]} />
        <Text style={styles.countdown} maxFontSizeMultiplier={1.15}>
          {formatTimerCountdown(remaining)}
        </Text>
        <Text style={styles.label} numberOfLines={1} maxFontSizeMultiplier={1.15}>
          {primary.label}
        </Text>
        {extraCount > 0 ? (
          <View style={styles.extraBadge}>
            <Text style={styles.extraBadgeText} maxFontSizeMultiplier={1.1}>
              {`+${extraCount}`}
            </Text>
          </View>
        ) : null}
        <Ionicons name="chevron-up" size={15} color={colors.buttonColor} />
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    start: spacing.lg,
    end: spacing.lg,
    zIndex: 10,
    alignItems: 'flex-start',
  },
  hostWithFab: {
    end: 88,
  },
  pill: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.primaryDark,
    borderRadius: radii.pill,
    paddingVertical: 11,
    paddingHorizontal: 14,
  },
  pillPaused: {
    backgroundColor: colors.ink2,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: radii.pill,
    backgroundColor: colors.primaryBright,
    flexShrink: 0,
  },
  dotPaused: {
    backgroundColor: colors.ink4,
  },
  countdown: {
    fontSize: 16.5,
    ...fontStyles.bodyBold,
    fontVariant: ['tabular-nums'],
    color: colors.buttonColor,
    includeFontPadding: false,
  },
  label: {
    flexShrink: 1,
    fontSize: 13,
    ...fontStyles.bodyMedium,
    color: colors.buttonColor,
    textAlign: 'left',
    includeFontPadding: false,
  },
  extraBadge: {
    backgroundColor: colors.primary,
    borderRadius: radii.pill,
    paddingVertical: 1.5,
    paddingHorizontal: 7,
    flexShrink: 0,
  },
  extraBadgeText: {
    fontSize: 11,
    ...fontStyles.bodyBold,
    color: colors.buttonColor,
    includeFontPadding: false,
  },
});
