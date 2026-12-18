import React, { useEffect, useRef, useState } from 'react';
import { Animated, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontStyles, radii, shadows, spacing, statusColors } from '@/theme';
import { CURATED_AVATAR_SOURCES } from '@/components/auth/avatar-builder';

const STEP_DURATION_MS = 3600;

const FLOW_STEPS: ReadonlyArray<{ key: string; label: string }> = [
  { key: 'collection', label: '1. אוסף הדמויות' },
  { key: 'photo', label: '2. יצירה מתמונה' },
];

const SHOWCASE_AVATARS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'lemon-grumpy', label: 'לימון חמוץ' },
  { id: 'puppy-chef', label: 'גור פירור' },
  { id: 'challah-shabbat', label: 'חלה של שבת' },
  { id: 'bear-baker', label: 'דובון קינמון' },
  { id: 'fox-chef', label: 'שועל משוכלל' },
  { id: 'avocado-ripe', label: 'אבוקדו בשל' },
  { id: 'cat-chef', label: 'חתול תיבול' },
  { id: 'croissant-sleepy', label: 'קרואסון עייף' },
];

const STYLE_CHIPS = ['בנדנה', 'סינר טרקוטה', 'כף עץ'];

export interface ClayAvatarTipPreviewProps {
  showPhotoStep?: boolean;
}

/**
 * Animated preview for the "אווטארים חדשים" tip card.
 * Reuses the already-bundled avatar assets (zero extra bundle size):
 *   1. Curated 24-avatar collection spotlight (shown to all users)
 *   2. Photo-to-avatar creator with headwear, outfit, color, and held item (approved/manager only)
 */
export function ClayAvatarTipPreview({ showPhotoStep = true }: ClayAvatarTipPreviewProps) {
  const [step, setStep] = useState(0);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const fadeAnim = useRef(new Animated.Value(1)).current;
  const slideAnim = useRef(new Animated.Value(0)).current;
  const progressAnim = useRef(new Animated.Value(0)).current;

  const activeStep = showPhotoStep ? step : 0;

  useEffect(() => {
    if (!showPhotoStep) {
      setStep(0);
      fadeAnim.setValue(1);
      slideAnim.setValue(0);
      progressAnim.setValue(0);
      return undefined;
    }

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
  }, [step, showPhotoStep, fadeAnim, slideAnim, progressAnim]);

  // Gently cycle the active highlight ring in Step 1
  useEffect(() => {
    if (activeStep !== 0) return undefined;
    const interval = setInterval(() => {
      setHighlightIdx((prev) => (prev + 1) % SHOWCASE_AVATARS.length);
    }, 900);
    return () => clearInterval(interval);
  }, [activeStep]);

  const progressWidth = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  const activeShowcase = SHOWCASE_AVATARS[highlightIdx];

  return (
    <View testID="clay-avatar-tip-preview" style={styles.root}>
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
          {activeStep === 0 ? (
            <View style={styles.collectionFrame}>
              <View style={styles.showcaseGrid}>
                {SHOWCASE_AVATARS.map((item, idx) => {
                  const active = idx === highlightIdx;
                  return (
                    <View key={item.id} style={styles.avatarTile}>
                      <View style={[styles.avatarCircle, active && styles.avatarCircleActive]}>
                        <Image
                          source={CURATED_AVATAR_SOURCES[item.id]}
                          style={styles.fullImg}
                          resizeMode="cover"
                        />
                      </View>
                    </View>
                  );
                })}
              </View>
              <View style={styles.namePill}>
                <Ionicons name="checkmark-circle" size={14} color={colors.primaryDark} />
                <Text style={styles.namePillText}>{activeShowcase.label}</Text>
              </View>
            </View>
          ) : (
            <View style={styles.photoFrame}>
              <View style={styles.transformRow}>
                <View style={styles.selfieCard}>
                  <Ionicons name="camera-outline" size={26} color={colors.primaryDark} />
                  <Text style={styles.selfieLabel}>התמונה שלך</Text>
                </View>

                <View style={styles.arrowBadge}>
                  <Ionicons name="sparkles" size={16} color={colors.surface0} />
                </View>

                <View style={styles.resultCircle}>
                  <Image
                    source={CURATED_AVATAR_SOURCES['chef-glasses']}
                    style={styles.fullImg}
                    resizeMode="cover"
                  />
                </View>
              </View>

              <View style={styles.chipsRow}>
                {STYLE_CHIPS.map((label) => (
                  <View key={label} style={styles.styleChip}>
                    <Text style={styles.styleChipText}>{label}</Text>
                  </View>
                ))}
              </View>
            </View>
          )}
        </Animated.View>
      </View>

      {showPhotoStep ? (
        <View style={styles.pillsRow}>
          {FLOW_STEPS.map((item, idx) => {
            const active = idx === activeStep;
            return (
              <Pressable
                key={item.key}
                testID={`clay-avatar-step-${item.key}`}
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
      ) : null}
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
    height: 220,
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
  collectionFrame: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },
  showcaseGrid: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 10,
  },
  avatarTile: {
    width: '21%',
    aspectRatio: 1,
  },
  avatarCircle: {
    width: '100%',
    height: '100%',
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: colors.surface0,
    borderWidth: 2,
    borderColor: colors.hairline,
  },
  avatarCircleActive: {
    borderWidth: 3,
    borderColor: colors.primary,
    transform: [{ scale: 1.07 }],
  },
  fullImg: {
    width: '100%',
    height: '100%',
  },
  namePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: radii.pill,
    backgroundColor: statusColors.approvedBg,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  namePillText: {
    fontSize: 12,
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
  },
  photoFrame: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    gap: spacing.md,
  },
  transformRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
  },
  selfieCard: {
    width: 84,
    height: 84,
    borderRadius: radii.xl,
    backgroundColor: colors.surface0,
    borderWidth: 1.5,
    borderColor: colors.hairlineStrong,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  selfieLabel: {
    fontSize: 11,
    ...fontStyles.bodyBold,
    color: colors.ink2,
  },
  arrowBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.level1,
  },
  resultCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    overflow: 'hidden',
    borderWidth: 3,
    borderColor: colors.primary,
    backgroundColor: colors.surface0,
    ...shadows.level1,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
  },
  styleChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
    backgroundColor: statusColors.approvedBg,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  styleChipText: {
    fontSize: 11.5,
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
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
