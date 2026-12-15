import React from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import {
  calculateTotalTime,
  formatCookingTime,
  getLocalizedCategoryName,
  getRecipeCompleteness,
  isDraftRecipe,
} from '@cookbook/core/recipe-utils/recipe-data-utils';
import {
  getRecipeStatus,
  RECIPE_STATUS,
  RECIPE_STATUS_LABELS,
} from '@cookbook/core/recipe-utils/recipe-status';
import { colors, fontStyles, radii, shadows, spacing, statusColors, typeScale } from '@/theme';
import { Badge, PressableScale, type BadgeTone } from '@/components/ui';
import { getCategoryPlaceholderImage } from '@/utils/category-images';
import type { RecipeDoc } from '@/services/recipes/recipe-service';
import { RecipePhoto } from './RecipePhoto';

export interface RecipeCardProps {
  recipe: RecipeDoc;
  isFavorite?: boolean;
  showFavorite?: boolean;
  showAddToMeal?: boolean;
  addToMealBusy?: boolean;
  compact?: boolean;
  dense?: boolean;
  hideStatuses?: string[];
  statusBadge?: React.ReactNode;
  footerSlot?: React.ReactNode;
  onPress?: (recipe: RecipeDoc) => void;
  onToggleFavorite?: (recipe: RecipeDoc) => void;
  onAddToMeal?: (recipe: RecipeDoc) => void;
  style?: StyleProp<ViewStyle>;
}

function resolveStatusDisplay(
  recipe: RecipeDoc,
  hideStatuses?: string[],
): { label: string; tone: BadgeTone } | null {
  const sharedBy = !recipe.ownView && recipe.sharedBy ? recipe.sharedBy : null;
  const status = sharedBy ? 'shared' : getRecipeStatus(recipe);
  if (!status) return null;
  if (hideStatuses && hideStatuses.includes(status)) return null;

  if (status === 'shared') {
    const firstName = (sharedBy?.name || '').trim().split(/\s+/)[0];
    return {
      label: firstName ? `שותף · ${firstName}` : 'שותף איתי',
      tone: 'neutral',
    };
  }

  const label = RECIPE_STATUS_LABELS[status] || status;
  switch (status) {
    case RECIPE_STATUS.PUBLISHED:
      return { label, tone: 'success' };
    case RECIPE_STATUS.PENDING:
    case RECIPE_STATUS.TO_TRY:
      return { label, tone: 'warning' };
    case RECIPE_STATUS.REJECTED:
      return { label, tone: 'danger' };
    case RECIPE_STATUS.PRIVATE:
    default:
      return { label, tone: 'neutral' };
  }
}

function getDifficultyColor(difficulty?: string): string {
  if (difficulty === 'קלה') return colors.primaryDark;
  if (difficulty === 'קשה') return colors.secondary;
  return colors.caution;
}

export const RecipeCard = React.memo(function RecipeCard({
  recipe,
  isFavorite = false,
  showFavorite = true,
  showAddToMeal = false,
  addToMealBusy = false,
  compact = false,
  dense = false,
  hideStatuses,
  statusBadge,
  footerSlot,
  onPress,
  onToggleFavorite,
  onAddToMeal,
  style,
}: RecipeCardProps) {
  const hasImages = Array.isArray(recipe.images) && recipe.images.length > 0;
  const totalTime = calculateTotalTime(recipe.prepTime, recipe.waitTime);
  const timeText = totalTime > 0 ? formatCookingTime(totalTime) : '';
  const categoryLabel = recipe.category ? getLocalizedCategoryName(recipe.category) : '';
  const placeholderImage = getCategoryPlaceholderImage(recipe.category);
  const statusDisplay = resolveStatusDisplay(recipe, hideStatuses);
  const isDraft = Boolean(recipe.ownView) && isDraftRecipe(recipe);
  const draftCompleteness = isDraft ? getRecipeCompleteness(recipe) : null;
  const isCompactMode = compact && !hasImages;

  const handleCardPress = () => {
    if (onPress) {
      onPress(recipe);
    } else {
      router.push(`/recipe/${recipe.id}`);
    }
  };

  const handleFavoritePress = (e: GestureResponderEvent) => {
    e.stopPropagation?.();
    onToggleFavorite?.(recipe);
  };

  const handleAddToMealPress = (e: GestureResponderEvent) => {
    e.stopPropagation?.();
    onAddToMeal?.(recipe);
  };

  const renderActions = () => (
    <View style={styles.actionsGroup}>
      {showFavorite ? (
        <PressableScale
          variant="icon"
          testID={`fav-btn-${recipe.id}`}
          accessibilityRole="button"
          accessibilityLabel={isFavorite ? 'הסר מהמועדפים' : 'הוסף למועדפים'}
          accessibilityState={{ selected: isFavorite }}
          hitSlop={6}
          onPress={handleFavoritePress}
          style={[styles.iconBtn, isFavorite && styles.iconBtnFavoriteActive]}
        >
          <Ionicons
            name={isFavorite ? 'heart' : 'heart-outline'}
            size={17}
            color={isFavorite ? colors.secondary : colors.ink2}
          />
        </PressableScale>
      ) : null}

      {showAddToMeal ? (
        <PressableScale
          variant="icon"
          testID={`card-add-meal-${recipe.id}`}
          accessibilityRole="button"
          accessibilityLabel="הוסף לארוחה שלי"
          disabled={addToMealBusy}
          hitSlop={6}
          onPress={handleAddToMealPress}
          style={styles.addMealBtn}
        >
          {addToMealBusy ? (
            <ActivityIndicator size="small" color={colors.primaryDark} />
          ) : (
            <Ionicons name="add" size={18} color={colors.primaryDark} />
          )}
        </PressableScale>
      ) : null}
    </View>
  );

  return (
    <PressableScale
      variant="card"
      testID={`recipe-card-${recipe.id}`}
      accessibilityRole="button"
      accessibilityLabel={recipe.name}
      onPress={handleCardPress}
      style={[styles.card, shadows.level1, isCompactMode && styles.cardCompact, style]}
    >
      {!isCompactMode ? (
        <View style={[styles.photoBox, dense && styles.photoBoxDense]}>
          <RecipePhoto recipe={recipe} size="thumb" fallbackIconSize={dense ? 22 : 28} />

          {statusBadge !== undefined ? (
            statusBadge ? (
              <View style={styles.statusOverlay} pointerEvents="none">
                {statusBadge}
              </View>
            ) : null
          ) : statusDisplay ? (
            <View style={styles.statusOverlay} pointerEvents="none">
              <Badge
                label={statusDisplay.label}
                tone={statusDisplay.tone}
                testID={`recipe-status-${recipe.id}`}
              />
            </View>
          ) : null}

          {isDraft ? (
            <View style={styles.draftOverlay} pointerEvents="none">
              <View testID={`recipe-draft-badge-${recipe.id}`} style={styles.draftPill}>
                <Ionicons name="create-outline" size={11} color={statusColors.pendingText} />
                <Text style={styles.draftPillText}>טיוטה</Text>
              </View>
            </View>
          ) : null}

          {showFavorite || showAddToMeal ? (
            <View style={[styles.actionsOverlay, dense && styles.actionsOverlayDense]}>
              {renderActions()}
            </View>
          ) : null}
        </View>
      ) : (
        <View style={styles.compactTopRow}>
          <View style={styles.compactTopStart}>
            {statusBadge !== undefined ? (
              statusBadge
            ) : statusDisplay ? (
              <Badge
                label={statusDisplay.label}
                tone={statusDisplay.tone}
                testID={`recipe-status-${recipe.id}`}
              />
            ) : placeholderImage ? (
              <Image
                source={placeholderImage}
                style={styles.compactCategoryThumb}
                contentFit="cover"
              />
            ) : (
              <View style={styles.compactCategoryFallback}>
                <Ionicons name="restaurant-outline" size={16} color={colors.ink3} />
              </View>
            )}
          </View>
          {showFavorite || showAddToMeal ? renderActions() : null}
        </View>
      )}

      <View style={[styles.body, isCompactMode && styles.bodyCompact, dense && styles.bodyDense]}>
        {categoryLabel ? (
          <Text style={styles.categoryText} numberOfLines={1} maxFontSizeMultiplier={1.2}>
            {categoryLabel}
          </Text>
        ) : null}

        <Text style={[styles.title, dense && styles.titleDense]} numberOfLines={dense ? 1 : 2}>
          {recipe.name}
        </Text>

        {!dense ? <View style={styles.divider} /> : null}

        <View style={styles.metaRow}>
          {timeText ? (
            <View style={styles.metaItem}>
              <Ionicons name="time-outline" size={13} color={colors.ink3} />
              <Text style={styles.metaText} numberOfLines={1} maxFontSizeMultiplier={1.2}>
                {timeText}
              </Text>
            </View>
          ) : null}

          {recipe.difficulty ? (
            <Text
              style={[styles.difficultyText, { color: getDifficultyColor(recipe.difficulty) }]}
              numberOfLines={1}
              maxFontSizeMultiplier={1.2}
            >
              {recipe.difficulty}
            </Text>
          ) : null}

          {!timeText && !recipe.difficulty && draftCompleteness ? (
            <Text style={styles.draftMetaText} numberOfLines={1} maxFontSizeMultiplier={1.2}>
              {draftCompleteness.missingCount === 1
                ? 'חסר פרט אחד'
                : `חסרים ${draftCompleteness.missingCount} פרטים`}
            </Text>
          ) : null}
        </View>

        {footerSlot ?? null}
      </View>
    </PressableScale>
  );
});

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface1,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.hairline,
    overflow: 'hidden',
  },
  cardCompact: {
    paddingTop: spacing.sm,
  },
  photoBox: {
    width: '100%',
    height: 158,
    backgroundColor: colors.surface2,
    position: 'relative',
  },
  photoBoxDense: {
    height: 112,
  },
  statusOverlay: {
    position: 'absolute',
    bottom: spacing.sm,
    start: spacing.sm,
    maxWidth: '88%',
  },
  draftOverlay: {
    position: 'absolute',
    top: spacing.sm,
    start: spacing.sm,
  },
  draftPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
    backgroundColor: statusColors.pendingBg,
    borderWidth: 1,
    borderColor: colors.caution,
  },
  draftPillText: {
    fontSize: 10.5,
    ...fontStyles.bodyBold,
    color: statusColors.pendingText,
    includeFontPadding: false,
  },
  draftMetaText: {
    fontSize: typeScale.stepMinus1,
    ...fontStyles.bodyMedium,
    color: statusColors.pendingText,
  },
  actionsOverlay: {
    position: 'absolute',
    top: spacing.sm,
    end: spacing.sm,
  },
  actionsOverlayDense: {
    top: 4,
    end: 4,
  },
  actionsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: radii.pill,
    backgroundColor: statusColors.whiteAlpha85,
    borderWidth: 1,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnFavoriteActive: {
    borderColor: colors.secondaryLight,
  },
  addMealBtn: {
    width: 32,
    height: 32,
    borderRadius: radii.pill,
    backgroundColor: statusColors.whiteAlpha85,
    borderWidth: 1,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.xs,
    gap: spacing.xs,
  },
  compactTopStart: {
    flexShrink: 1,
  },
  compactCategoryThumb: {
    width: 30,
    height: 30,
    borderRadius: radii.sm,
    backgroundColor: colors.surface2,
  },
  compactCategoryFallback: {
    width: 30,
    height: 30,
    borderRadius: radii.sm,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    padding: spacing.md,
    gap: 5,
  },
  bodyCompact: {
    paddingTop: spacing.xs,
  },
  bodyDense: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 2,
  },
  categoryText: {
    fontSize: 11.5,
    ...fontStyles.bodyMedium,
    color: colors.primaryDark,
    textAlign: 'left',
    includeFontPadding: false,
  },
  title: {
    fontSize: typeScale.step0,
    ...fontStyles.heading,
    color: colors.ink,
    lineHeight: 21,
    minHeight: 42,
    textAlign: 'left',
  },
  titleDense: {
    fontSize: 13.5,
    lineHeight: 18,
    minHeight: 18,
  },
  divider: {
    height: 1,
    backgroundColor: colors.hairline,
    marginVertical: 2,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
    minHeight: 18,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
  },
  metaText: {
    fontSize: 11.5,
    ...fontStyles.bodyMedium,
    color: colors.ink3,
    includeFontPadding: false,
  },
  difficultyText: {
    fontSize: 11.5,
    ...fontStyles.bodyBold,
    includeFontPadding: false,
  },
});
