import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { CookbookTip } from '@cookbook/core/cookbook-tips';
import { colors, fontStyles, radii, spacing, statusColors } from '@/theme';
import {
  WidgetPreviewCard,
  type PreviewableWidgetKey,
} from '@/components/onboarding/WidgetPreviewCard';
import { ShareImportFlowPreview } from './ShareImportFlowPreview';
import { ClayAvatarTipPreview } from './ClayAvatarTipPreview';

const WELCOME_ART = require('../../../assets/onboarding/welcome.jpg');
const SCREEN_MY_MEAL = require('../../../assets/onboarding/screen_my_meal.jpg');
const PREVIEW_COOK_MODE = require('../../../assets/tips/preview_cook_mode.jpg');
const PREVIEW_COOK_TIMERS = require('../../../assets/tips/preview_cook_timers.jpg');
const PREVIEW_PRIVATE_SHARE = require('../../../assets/tips/preview_private_share.jpg');
const PREVIEW_SUGGEST_EDIT = require('../../../assets/tips/preview_suggest_edit.jpg');
const PREVIEW_NOTIFICATIONS = require('../../../assets/tips/preview_notifications.jpg');

export const TIP_WIDGET_CHOICES: ReadonlyArray<{ key: PreviewableWidgetKey; label: string }> = [
  { key: 'shortcuts', label: 'קיצורי דרך' },
  { key: 'daily', label: 'מה נבשל היום?' },
  { key: 'search', label: 'חיפוש מהיר' },
];

export interface TipPreviewCardProps {
  tip: CookbookTip;
  isApproved?: boolean;
  selectedWidget: PreviewableWidgetKey;
  pinnedWidgets: PreviewableWidgetKey[];
  widgetFeedback: string | null;
  onSelectWidget: (key: PreviewableWidgetKey) => void;
}

export function TipPreviewCard({
  tip,
  isApproved = false,
  selectedWidget,
  pinnedWidgets,
  widgetFeedback,
  onSelectWidget,
}: TipPreviewCardProps) {
  switch (tip.preview) {
    // Real cropped CookModePanel screenshot flush to container (zero double edges)
    case 'cook-mode':
      return (
        <View style={[styles.screenshotStage, styles.cookModeStage, { aspectRatio: 720 / 448 }]}>
          <Image source={PREVIEW_COOK_MODE} style={styles.screenshotImage} resizeMode="cover" />
        </View>
      );

    case 'cook-timers':
      return (
        <View style={[styles.screenshotStage, styles.cookModeStage, { aspectRatio: 720 / 531 }]}>
          <Image source={PREVIEW_COOK_TIMERS} style={styles.screenshotImage} resizeMode="cover" />
        </View>
      );

    // Fixed-height widget preview stage (matches WidgetPreviewCard height 196 -> zero layout shift)
    case 'widgets':
      return (
        <View style={styles.widgetStage}>
          <View style={styles.widgetFixedStage}>
            <WidgetPreviewCard selected={selectedWidget} />
          </View>
          <View style={styles.widgetPillsRow}>
            {TIP_WIDGET_CHOICES.map((choice) => {
              const active = selectedWidget === choice.key;
              const pinned = pinnedWidgets.includes(choice.key);
              return (
                <Pressable
                  key={choice.key}
                  testID={`tip-widget-pill-${choice.key}`}
                  onPress={() => onSelectWidget(choice.key)}
                  style={[styles.widgetPill, active && styles.widgetPillActive]}
                >
                  <Text
                    style={[styles.widgetPillText, active && styles.widgetPillTextActive]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.85}
                  >
                    {pinned ? `✓ ${choice.label}` : choice.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {widgetFeedback ? (
            <View style={styles.feedbackPill}>
              <Ionicons name="checkmark-circle" size={15} color={colors.primaryDark} />
              <Text style={styles.feedbackText}>{widgetFeedback}</Text>
            </View>
          ) : null}
        </View>
      );

    // Auto-advancing 3-step animated flow (Share -> Background -> Auto-saved Draft)
    case 'share-import':
      return <ShareImportFlowPreview />;

    case 'clay-avatars':
      return <ClayAvatarTipPreview showPhotoStep={isApproved} />;

    // Larger, clearly legible My Meal preview
    case 'my-meal':
      return (
        <View style={styles.myMealStage}>
          <Image source={SCREEN_MY_MEAL} style={styles.myMealImage} resizeMode="contain" />
        </View>
      );

    // Real Private Recipe Share menu ("שיתוף המתכון") screenshot
    case 'private-recipes':
      return (
        <View style={[styles.screenshotStage, { aspectRatio: 720 / 440 }]}>
          <Image source={PREVIEW_PRIVATE_SHARE} style={styles.screenshotImage} resizeMode="cover" />
        </View>
      );

    // Real Recipe page with More menu ("פעולות על המתכון -> הצע עריכה") open
    case 'suggest-edit':
      return (
        <View style={[styles.screenshotStage, { aspectRatio: 720 / 356 }]}>
          <Image source={PREVIEW_SUGGEST_EDIT} style={styles.screenshotImage} resizeMode="cover" />
        </View>
      );

    // Real Notifications menu (master toggle + expanded categories dropdown)
    case 'notifications':
      return (
        <View style={[styles.screenshotStage, { aspectRatio: 720 / 984 }]}>
          <Image source={PREVIEW_NOTIFICATIONS} style={styles.screenshotImage} resizeMode="cover" />
        </View>
      );

    case 'onboarding':
    default:
      return (
        <View style={styles.artStage}>
          <Image source={WELCOME_ART} style={styles.artImage} resizeMode="contain" />
        </View>
      );
  }
}

const styles = StyleSheet.create({
  screenshotStage: {
    width: '100%',
    backgroundColor: colors.surface1,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    overflow: 'hidden',
  },
  cookModeStage: {
    borderWidth: 1.5,
    borderColor: colors.primary,
  },
  screenshotImage: {
    width: '100%',
    height: '100%',
  },
  widgetStage: {
    width: '100%',
    backgroundColor: colors.surface0,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  widgetFixedStage: {
    width: '100%',
    height: 196,
    alignItems: 'center',
    justifyContent: 'center',
  },
  widgetPillsRow: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  widgetPill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    paddingVertical: 7,
    borderRadius: radii.pill,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  widgetPillActive: {
    backgroundColor: statusColors.approvedBg,
    borderColor: colors.primary,
  },
  widgetPillText: {
    fontSize: 11.5,
    ...fontStyles.bodyMedium,
    color: colors.ink2,
    textAlign: 'center',
  },
  widgetPillTextActive: {
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
  },
  feedbackPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
    borderRadius: radii.pill,
    backgroundColor: statusColors.approvedBg,
  },
  feedbackText: {
    fontSize: 12,
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
  },
  myMealStage: {
    width: '100%',
    height: 244,
    backgroundColor: colors.surface0,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: spacing.xs,
    overflow: 'hidden',
  },
  myMealImage: {
    width: '100%',
    height: '100%',
    borderRadius: radii.md,
  },
  artStage: {
    width: '100%',
    height: 200,
    backgroundColor: colors.surface0,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: spacing.sm,
    overflow: 'hidden',
  },
  artImage: {
    width: '100%',
    height: '100%',
  },
});
