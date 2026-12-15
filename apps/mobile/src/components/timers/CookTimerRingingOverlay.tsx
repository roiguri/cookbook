import React from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { formatTimerCountdown } from '@cookbook/core/recipe-utils/step-timers';
import { useCookTimers } from '@/context/CookTimerContext';
import { PressableScale } from '@/components/ui';
import { colors, fontStyles, radii, shadows, spacing, statusColors, typeScale } from '@/theme';

export function CookTimerRingingOverlay() {
  const { timers, nowMs, addOneMinute, dismissTimer } = useCookTimers();

  const ringingTimer = timers.find((t) => t.status === 'ringing');
  if (!ringingTimer) return null;

  const overtimeMs = ringingTimer.endEpochMs > 0 ? Math.max(0, nowMs - ringingTimer.endEpochMs) : 0;
  const stepText = ringingTimer.stepIndex >= 0 ? `שלב ${ringingTimer.stepIndex + 1}` : '';
  const subtitle = [
    ringingTimer.recipeName,
    stepText && !ringingTimer.label.includes('שלב') ? stepText : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Modal
      visible
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => void dismissTimer(ringingTimer.id)}
    >
      <SafeAreaView testID="cook-timer-ringing-overlay" style={styles.screen}>
        <View style={styles.badge}>
          <Ionicons name="notifications" size={16} color={colors.secondary} />
          <Text style={styles.badgeText}>הטיימר הסתיים!</Text>
        </View>

        <View style={styles.ringHalo}>
          <View style={[styles.ringCircle, shadows.level2]}>
            <Text style={styles.zeroTime} maxFontSizeMultiplier={1.1}>
              00:00
            </Text>
            {overtimeMs >= 1000 ? (
              <Text style={styles.overtime} maxFontSizeMultiplier={1.1}>
                {`+${formatTimerCountdown(overtimeMs)}`}
              </Text>
            ) : null}
          </View>
        </View>

        <View style={styles.titleBlock}>
          <Text style={styles.title}>{ringingTimer.label}</Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>

        <View style={styles.actions}>
          <PressableScale
            testID="cook-timer-ringing-stop-btn"
            accessibilityRole="button"
            onPress={() => void dismissTimer(ringingTimer.id)}
            style={[styles.stopBtn, shadows.level2]}
          >
            <Text style={styles.stopBtnText}>עצור טיימר</Text>
          </PressableScale>

          <PressableScale
            testID="cook-timer-ringing-add1m-btn"
            accessibilityRole="button"
            onPress={() => void addOneMinute(ringingTimer.id)}
            style={styles.addBtn}
          >
            <Text style={styles.addBtnText}>+1:00 דקה נוספת</Text>
          </PressableScale>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.surface0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    gap: spacing.xl,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: statusColors.rejectedBg,
    borderRadius: radii.pill,
    paddingVertical: 7,
    paddingHorizontal: 15,
  },
  badgeText: {
    fontSize: 14,
    ...fontStyles.bodyBold,
    color: colors.secondary,
  },
  ringHalo: {
    padding: 16,
    borderRadius: radii.pill,
    backgroundColor: statusColors.approvedBg,
  },
  ringCircle: {
    width: 204,
    height: 204,
    borderRadius: radii.pill,
    backgroundColor: colors.surface1,
    borderWidth: 5,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  zeroTime: {
    fontSize: 46,
    ...fontStyles.bodyBold,
    fontVariant: ['tabular-nums'],
    color: colors.primaryDark,
    includeFontPadding: false,
  },
  overtime: {
    fontSize: 15,
    ...fontStyles.bodyBold,
    fontVariant: ['tabular-nums'],
    color: colors.secondary,
    includeFontPadding: false,
  },
  titleBlock: {
    alignItems: 'center',
    gap: 6,
  },
  title: {
    fontSize: typeScale.step2,
    ...fontStyles.heading,
    color: colors.ink,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: typeScale.step0,
    ...fontStyles.body,
    color: colors.ink3,
    textAlign: 'center',
  },
  actions: {
    width: '100%',
    maxWidth: 360,
    gap: spacing.md,
    marginTop: spacing.sm,
  },
  stopBtn: {
    height: 54,
    borderRadius: radii.pill,
    backgroundColor: colors.primaryDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopBtnText: {
    fontSize: 17,
    ...fontStyles.bodyBold,
    color: colors.buttonColor,
  },
  addBtn: {
    height: 48,
    borderRadius: radii.pill,
    backgroundColor: colors.surface1,
    borderWidth: 1.5,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtnText: {
    fontSize: 15,
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
  },
});
