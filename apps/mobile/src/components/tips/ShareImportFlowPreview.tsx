import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontStyles, radii, shadows, spacing, statusColors } from '@/theme';

const PREVIEW_SHARE_SHEET = require('../../../assets/tips/preview_share_sheet.jpg');
const WELCOME_ART = require('../../../assets/onboarding/welcome.jpg');

const STEP_DURATION_MS = 3200;

const FLOW_STEPS: ReadonlyArray<{ key: string; label: string }> = [
  { key: 'share', label: '1. שיתוף' },
  { key: 'background', label: '2. ברקע' },
  { key: 'draft', label: '3. ב״לנסות״' },
];

const SOURCE_CHIPS: ReadonlyArray<{ icon: keyof typeof Ionicons.glyphMap; label: string }> = [
  { icon: 'logo-instagram', label: 'אינסטגרם' },
  { icon: 'logo-tiktok', label: 'טיקטוק' },
  { icon: 'logo-youtube', label: 'יוטיוב' },
  { icon: 'globe-outline', label: 'אתרים' },
  { icon: 'image-outline', label: 'תמונות' },
];

/**
 * Auto-advancing 3-step animated storyboard for the "ייבוא חכם מכל מקום"
 * tip card. Cycles smoothly like an animated GIF (zero extra bundle weight,
 * theme-tokenized, RTL-native) while allowing users to tap any step pill.
 */
export function ShareImportFlowPreview() {
  const [step, setStep] = useState(0);
  const fadeAnim = useRef(new Animated.Value(1)).current;
  const slideAnim = useRef(new Animated.Value(0)).current;
  const progressAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    fadeAnim.setValue(0);
    slideAnim.setValue(8);
    progressAnim.setValue(0);

    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 280,
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 280,
        useNativeDriver: true,
      }),
      Animated.timing(progressAnim, {
        toValue: 1,
        duration: STEP_DURATION_MS,
        useNativeDriver: false,
      }),
    ]).start();

    const timer = setTimeout(() => {
      setStep((prev) => (prev + 1) % FLOW_STEPS.length);
    }, STEP_DURATION_MS);

    return () => {
      clearTimeout(timer);
      progressAnim.stopAnimation();
    };
  }, [step, fadeAnim, slideAnim, progressAnim]);

  const progressWidth = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  return (
    <View testID="share-import-flow-preview" style={styles.root}>
      {/* Fixed-height animated stage (zero layout shift across frames) */}
      <View style={styles.stage}>
        <Animated.View
          style={[
            styles.frameWrap,
            {
              opacity: fadeAnim,
              transform: [{ translateY: slideAnim }],
            },
          ]}
        >
          {step === 0 ? (
            <View style={styles.shareFrame}>
              <View style={styles.sourceRow}>
                {SOURCE_CHIPS.map((chip) => (
                  <View key={chip.label} style={styles.sourceChip}>
                    <Ionicons name={chip.icon} size={12} color={colors.primaryDark} />
                    <Text style={styles.sourceChipText}>{chip.label}</Text>
                  </View>
                ))}
              </View>
              <View style={styles.shareImageWrap}>
                <Image source={PREVIEW_SHARE_SHEET} style={styles.shareImage} resizeMode="cover" />
              </View>
            </View>
          ) : step === 1 ? (
            <View style={styles.centerFrame}>
              <View style={styles.mockInboxCard}>
                <View style={styles.mockInboxIcon}>
                  <ActivityIndicator size="small" color={colors.primaryDark} />
                </View>
                <View style={styles.mockInboxTextCol}>
                  <Text style={styles.mockInboxTitle} numberOfLines={1}>
                    instagram.com
                  </Text>
                  <Text style={styles.mockInboxSub} numberOfLines={1}>
                    מחלץ מתכון ברקע...
                  </Text>
                </View>
                <Ionicons name="sparkles" size={16} color={colors.primary} />
              </View>

              <View style={styles.captionPill}>
                <Ionicons name="phone-portrait-outline" size={14} color={colors.ink2} />
                <Text style={styles.captionPillText}>
                  ממשיכים לגלול כרגיל, אנחנו מטפלים בהכל ברקע
                </Text>
              </View>
            </View>
          ) : (
            <View style={styles.centerFrame}>
              <View style={styles.mockPushBanner}>
                <View style={styles.mockPushIcon}>
                  <Ionicons name="notifications" size={14} color={colors.primaryDark} />
                </View>
                <View style={styles.mockPushTextCol}>
                  <Text style={styles.mockPushTitle} numberOfLines={1}>
                    המתכון נשמר אצלך בטיוטות!
                  </Text>
                  <Text style={styles.mockPushBody} numberOfLines={1}>
                    פסטה רוזה קרמית · לחצו לפתיחה
                  </Text>
                </View>
              </View>

              <View style={styles.mockDraftCard}>
                <Image source={WELCOME_ART} style={styles.mockDraftThumb} resizeMode="cover" />
                <View style={styles.mockDraftMeta}>
                  <View style={styles.mockDraftBadgeRow}>
                    <View style={styles.draftBadge}>
                      <Text style={styles.draftBadgeText}>טיוטה</Text>
                    </View>
                    <View style={styles.toTryBadge}>
                      <Text style={styles.toTryBadgeText}>לנסות</Text>
                    </View>
                  </View>
                  <Text style={styles.mockDraftTitle} numberOfLines={1}>
                    פסטה רוזה קרמית
                  </Text>
                  <Text style={styles.mockDraftCredit} numberOfLines={1}>
                    @chef · instagram.com
                  </Text>
                </View>
              </View>
            </View>
          )}
        </Animated.View>
      </View>

      {/* Interactive step pills with live progress bar */}
      <View style={styles.pillsRow}>
        {FLOW_STEPS.map((item, idx) => {
          const active = idx === step;
          return (
            <Pressable
              key={item.key}
              testID={`share-flow-step-${item.key}`}
              accessibilityRole="button"
              onPress={() => setStep(idx)}
              style={[styles.stepPill, active && styles.stepPillActive]}
            >
              <Text
                style={[styles.stepPillText, active && styles.stepPillTextActive]}
                numberOfLines={1}
              >
                {item.label}
              </Text>
              <View style={styles.progressTrack}>
                {active ? (
                  <Animated.View style={[styles.progressFill, { width: progressWidth }]} />
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    width: '100%',
    gap: spacing.sm,
  },
  stage: {
    width: '100%',
    height: 224,
    borderRadius: radii.lg,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    overflow: 'hidden',
  },
  frameWrap: {
    flex: 1,
    width: '100%',
  },
  shareFrame: {
    flex: 1,
    paddingTop: spacing.sm,
    gap: spacing.xs,
  },
  sourceRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: spacing.sm,
  },
  sourceChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radii.pill,
    backgroundColor: statusColors.approvedBg,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  sourceChipText: {
    fontSize: 11,
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
  },
  shareImageWrap: {
    flex: 1,
    width: '100%',
    overflow: 'hidden',
  },
  shareImage: {
    width: '100%',
    height: '100%',
  },
  centerFrame: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    gap: spacing.md,
  },
  mockInboxCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: colors.surface0,
    borderWidth: 1,
    borderColor: colors.primary,
    ...shadows.level1,
  },
  mockInboxIcon: {
    width: 36,
    height: 36,
    borderRadius: radii.md,
    backgroundColor: statusColors.approvedBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mockInboxTextCol: {
    flex: 1,
    gap: 2,
  },
  mockInboxTitle: {
    fontSize: 14,
    ...fontStyles.bodyBold,
    color: colors.ink,
    textAlign: 'left',
  },
  mockInboxSub: {
    fontSize: 12,
    ...fontStyles.body,
    color: colors.ink3,
    textAlign: 'left',
  },
  captionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radii.pill,
    backgroundColor: colors.surface2,
  },
  captionPillText: {
    fontSize: 12,
    ...fontStyles.bodyMedium,
    color: colors.ink2,
    textAlign: 'center',
  },
  mockPushBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: 10,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    backgroundColor: statusColors.approvedBg,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  mockPushIcon: {
    width: 28,
    height: 28,
    borderRadius: radii.pill,
    backgroundColor: colors.surface0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mockPushTextCol: {
    flex: 1,
    gap: 1,
  },
  mockPushTitle: {
    fontSize: 12.5,
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
    textAlign: 'left',
  },
  mockPushBody: {
    fontSize: 11.5,
    ...fontStyles.body,
    color: colors.ink2,
    textAlign: 'left',
  },
  mockDraftCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radii.lg,
    backgroundColor: colors.surface0,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    ...shadows.level1,
  },
  mockDraftThumb: {
    width: 68,
    height: 68,
    borderRadius: radii.md,
    backgroundColor: colors.surface2,
  },
  mockDraftMeta: {
    flex: 1,
    gap: 4,
  },
  mockDraftBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  draftBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radii.pill,
    backgroundColor: statusColors.pendingBg,
  },
  draftBadgeText: {
    fontSize: 10.5,
    ...fontStyles.bodyBold,
    color: statusColors.pendingText,
  },
  toTryBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radii.pill,
    backgroundColor: statusColors.approvedBg,
  },
  toTryBadgeText: {
    fontSize: 10.5,
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
  },
  mockDraftTitle: {
    fontSize: 14,
    ...fontStyles.bodyBold,
    color: colors.ink,
    textAlign: 'left',
  },
  mockDraftCredit: {
    fontSize: 11.5,
    ...fontStyles.body,
    color: colors.ink3,
    textAlign: 'left',
  },
  pillsRow: {
    flexDirection: 'row',
    gap: 6,
  },
  stepPill: {
    flex: 1,
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderRadius: radii.md,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.hairline,
    alignItems: 'center',
    gap: 5,
    overflow: 'hidden',
  },
  stepPillActive: {
    backgroundColor: statusColors.approvedBg,
    borderColor: colors.primary,
  },
  stepPillText: {
    fontSize: 11.5,
    ...fontStyles.bodyMedium,
    color: colors.ink3,
  },
  stepPillTextActive: {
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
  },
  progressTrack: {
    width: '100%',
    height: 3,
    borderRadius: radii.pill,
    backgroundColor: colors.hairline,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.primary,
    borderRadius: radii.pill,
  },
});
