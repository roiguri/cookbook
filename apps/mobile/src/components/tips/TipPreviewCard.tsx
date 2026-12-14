import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { CookbookTip } from '@cookbook/core/cookbook-tips';
import { colors, fontStyles, radii, spacing, statusColors } from '@/theme';
import { Badge } from '@/components/ui';
import {
  WidgetPreviewCard,
  type PreviewableWidgetKey,
} from '@/components/onboarding/WidgetPreviewCard';

const WELCOME_ART = require('../../../assets/onboarding/welcome.jpg');
const NOTIFICATIONS_ART = require('../../../assets/onboarding/notifications.jpg');
const SCREEN_MY_MEAL = require('../../../assets/onboarding/screen_my_meal.jpg');
const SCREEN_IMPORT = require('../../../assets/onboarding/screen_import.jpg');

export const TIP_WIDGET_CHOICES: ReadonlyArray<{ key: PreviewableWidgetKey; label: string }> = [
  { key: 'shortcuts', label: 'חיפוש וקיצורי דרך' },
  { key: 'daily', label: 'מה נבשל היום?' },
  { key: 'search', label: 'חיפוש מהיר' },
];

export interface TipPreviewCardProps {
  tip: CookbookTip;
  selectedWidget: PreviewableWidgetKey;
  pinnedWidgets: PreviewableWidgetKey[];
  widgetFeedback: string | null;
  onSelectWidget: (key: PreviewableWidgetKey) => void;
}

export function TipPreviewCard({
  tip,
  selectedWidget,
  pinnedWidgets,
  widgetFeedback,
  onSelectWidget,
}: TipPreviewCardProps) {
  switch (tip.preview) {
    case 'cook-mode':
      return (
        <View style={styles.card}>
          <View style={styles.cookTopRow}>
            <View style={styles.awakePill}>
              <Ionicons name="sunny-outline" size={14} color={statusColors.pendingText} />
              <Text style={styles.awakePillText}>מסך דלוק</Text>
            </View>
            <View style={styles.ingredientsChip}>
              <Ionicons name="list-outline" size={14} color={statusColors.approvedText} />
              <Text style={styles.ingredientsChipText}>מצרכים נגישים</Text>
            </View>
          </View>
          <View style={styles.cookStepMock}>
            <View style={styles.cookStepBadge}>
              <Text style={styles.cookStepBadgeText}>שלב 2 מתוך 5</Text>
            </View>
            <Text style={styles.cookStepTitle}>מערבבים עד לקבלת תערובת חלקה ואחידה</Text>
            <View style={styles.cookCheckRow}>
              <Ionicons name="checkmark-circle" size={16} color={colors.primary} />
              <Text style={styles.cookCheckText}>2 כוסות קמח · כפית אבקת אפייה</Text>
            </View>
          </View>
        </View>
      );

    case 'widgets':
      return (
        <View style={[styles.card, styles.widgetsCard]}>
          <View style={styles.widgetPreviewWrap}>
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
                  <Text style={[styles.widgetPillText, active && styles.widgetPillTextActive]}>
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

    case 'share-import':
      return (
        <View style={[styles.card, styles.imageCard]}>
          <Image source={SCREEN_IMPORT} style={styles.previewImage} resizeMode="cover" />
        </View>
      );

    case 'my-meal':
      return (
        <View style={[styles.card, styles.imageCard]}>
          <Image source={SCREEN_MY_MEAL} style={styles.previewImage} resizeMode="cover" />
        </View>
      );

    case 'private-recipes':
      return (
        <View style={styles.card}>
          <View style={styles.statusRow}>
            <Badge label="פרטי" tone="neutral" />
            <Ionicons name="arrow-back" size={14} color={colors.ink4} />
            <Badge label="שותף עם משפחה" tone="primary" />
            <Ionicons name="arrow-back" size={14} color={colors.ink4} />
            <Badge label="בספר המשפחתי" tone="success" />
          </View>
          <Text style={styles.miniCaption}>
            מתחילים פרטי, משתפים עם מי שבוחרים, ומפרסמים כשמוכן לכולם
          </Text>
        </View>
      );

    case 'suggest-edit':
      return (
        <View style={styles.card}>
          <View style={styles.suggestPill}>
            <Ionicons name="create-outline" size={20} color={statusColors.rejectedText} />
            <Text style={styles.suggestPillText}>הצע עריכה למתכון</Text>
          </View>
          <Text style={styles.miniCaption}>מתפריט שלוש הנקודות בראש כל מתכון מפורסם</Text>
        </View>
      );

    case 'notifications':
      return (
        <View style={[styles.card, styles.artCard]}>
          <Image source={NOTIFICATIONS_ART} style={styles.artImage} resizeMode="contain" />
        </View>
      );

    case 'onboarding':
    default:
      return (
        <View style={[styles.card, styles.artCard]}>
          <Image source={WELCOME_ART} style={styles.artImage} resizeMode="contain" />
        </View>
      );
  }
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface1,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 168,
  },
  widgetsCard: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  widgetPreviewWrap: {
    width: '100%',
    alignItems: 'center',
  },
  widgetPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  widgetPill: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.surface0,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  widgetPillActive: {
    backgroundColor: statusColors.approvedBg,
    borderColor: colors.primary,
  },
  widgetPillText: {
    fontSize: 12,
    ...fontStyles.bodyMedium,
    color: colors.ink2,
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
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: statusColors.approvedBg,
  },
  feedbackText: {
    fontSize: 12,
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
  },
  cookTopRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  awakePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: statusColors.pendingBg,
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  awakePillText: {
    fontSize: 12,
    ...fontStyles.bodyBold,
    color: statusColors.pendingText,
  },
  ingredientsChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: statusColors.approvedBg,
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  ingredientsChipText: {
    fontSize: 12,
    ...fontStyles.bodyBold,
    color: statusColors.approvedText,
  },
  cookStepMock: {
    width: '100%',
    backgroundColor: colors.surface0,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  cookStepBadge: {
    alignSelf: 'flex-start',
  },
  cookStepBadgeText: {
    fontSize: 11,
    ...fontStyles.bodyBold,
    color: colors.ink3,
  },
  cookStepTitle: {
    fontSize: 15,
    ...fontStyles.bodyBold,
    color: colors.ink,
    textAlign: 'left',
  },
  cookCheckRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: 2,
  },
  cookCheckText: {
    fontSize: 12,
    ...fontStyles.body,
    color: colors.ink2,
  },
  imageCard: {
    padding: 0,
    overflow: 'hidden',
    height: 196,
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  artCard: {
    backgroundColor: colors.surface0,
    padding: spacing.sm,
    height: 184,
  },
  artImage: {
    width: '100%',
    height: '100%',
  },
  statusRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  miniCaption: {
    fontSize: 13,
    ...fontStyles.body,
    color: colors.ink3,
    textAlign: 'center',
    lineHeight: 19,
  },
  suggestPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: statusColors.rejectedBg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radii.pill,
  },
  suggestPillText: {
    fontSize: 15,
    ...fontStyles.bodyBold,
    color: statusColors.rejectedText,
  },
});
