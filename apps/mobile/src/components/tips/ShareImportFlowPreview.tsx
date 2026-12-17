import React, { useEffect, useRef, useState } from 'react';
import { Animated, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontStyles, radii, spacing, statusColors } from '@/theme';

const PREVIEW_SHARE_SHEET = require('../../../assets/tips/preview_share_sheet.jpg');
const PREVIEW_IMPORT_PROCESSING = require('../../../assets/tips/preview_import_processing.jpg');
const PREVIEW_IMPORT_DRAFT = require('../../../assets/tips/preview_import_draft.jpg');

const STEP_DURATION_MS = 3400;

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
 * Auto-advancing 3-step animated preview for the "ייבוא חכם מכל מקום" tip card.
 * Cycles through three real app screenshots of the same recipe ("שקשוקה של שבת"
 * from Instagram): Android Share Sheet -> background extraction strip ->
 * saved private draft in "לנסות". Users can also tap any step pill directly.
 */
export function ShareImportFlowPreview() {
  const [step, setStep] = useState(0);
  const fadeAnim = useRef(new Animated.Value(1)).current;
  const slideAnim = useRef(new Animated.Value(0)).current;
  const progressAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    fadeAnim.setValue(0);
    slideAnim.setValue(6);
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
      {/* Fixed-aspect animated stage (zero layout shift across all 3 real screenshots) */}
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
                    <Ionicons name={chip.icon} size={11} color={colors.primaryDark} />
                    <Text style={styles.sourceChipText}>{chip.label}</Text>
                  </View>
                ))}
              </View>
              <View style={styles.shareImageWrap}>
                <Image source={PREVIEW_SHARE_SHEET} style={styles.fullImage} resizeMode="contain" />
              </View>
            </View>
          ) : step === 1 ? (
            <Image source={PREVIEW_IMPORT_PROCESSING} style={styles.fullImage} resizeMode="cover" />
          ) : (
            <Image source={PREVIEW_IMPORT_DRAFT} style={styles.fullImage} resizeMode="cover" />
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
    aspectRatio: 720 / 767,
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
    paddingTop: spacing.xs,
    gap: spacing.xs,
    backgroundColor: colors.surface1,
  },
  sourceRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: spacing.xs,
  },
  sourceChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radii.pill,
    backgroundColor: statusColors.approvedBg,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  sourceChipText: {
    fontSize: 10.5,
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
  },
  shareImageWrap: {
    flex: 1,
    width: '100%',
    overflow: 'hidden',
  },
  fullImage: {
    width: '100%',
    height: '100%',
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
