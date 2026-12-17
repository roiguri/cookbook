import React from 'react';
import { StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontStyles, radii, spacing, statusColors } from '@/theme';
import { HorizontalFadeScroll, PressableScale } from '@/components/ui';
import type { RecipeFilters } from './FilterSheet';

export interface ActiveFilterChipsBarProps {
  filters: RecipeFilters;
  showFavoritesPill?: boolean;
  onChangeFilters: (updater: (prev: RecipeFilters) => RecipeFilters) => void;
  onClearAll: () => void;
  contentContainerStyle?: StyleProp<ViewStyle>;
}

function getCookingTimeLabel(cookingTime: string): string {
  if (cookingTime === '0-30') return '0-30 דקות';
  if (cookingTime === '31-60') return '31-60 דקות';
  return 'מעל שעה';
}

function getSourceLabel(source?: string): string {
  if (source === 'mine') return 'שלי';
  if (source === 'drafts') return 'טיוטות';
  if (source === 'saved') return 'שמרתי';
  if (source === 'shared') return 'שותפו איתי';
  return '';
}

function getSortLabel(sort?: string): string {
  if (sort === 'fastest') return 'מיון: זמן הכנה';
  if (sort === 'alpha') return 'מיון: א-ת';
  return '';
}

/**
 * Horizontal RTL strip of removable active filter pills + `"נקה הכל"`,
 * shared by `CategoriesScreen` and `MyRecipesScreen`.
 */
export function ActiveFilterChipsBar({
  filters,
  showFavoritesPill = false,
  onChangeFilters,
  onClearAll,
  contentContainerStyle,
}: ActiveFilterChipsBarProps) {
  const hasFavorites = Boolean(showFavoritesPill && filters.favoritesOnly);
  const hasSource = Boolean(filters.source && filters.source !== 'all');
  const hasSort = Boolean(filters.sort && filters.sort !== 'newest');
  const tags = Array.isArray(filters.tags) ? filters.tags : [];
  const hasAny =
    hasFavorites ||
    hasSource ||
    hasSort ||
    Boolean(filters.cookingTime) ||
    Boolean(filters.difficulty) ||
    Boolean(filters.mainIngredient) ||
    tags.length > 0;

  if (!hasAny) return null;

  return (
    <HorizontalFadeScroll
      fadeWidth={24}
      contentContainerStyle={[styles.row, contentContainerStyle]}
    >
      {hasSource ? (
        <PressableScale
          variant="button"
          testID="active-filter-source"
          onPress={() => onChangeFilters((prev) => ({ ...prev, source: 'all' }))}
          accessibilityRole="button"
          accessibilityLabel="הסר סינון מקור"
          hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
          style={styles.pill}
        >
          <Text maxFontSizeMultiplier={1.2} style={styles.pillText}>
            {getSourceLabel(filters.source)}
          </Text>
          <Ionicons name="close" size={14} color={colors.primaryDark} />
        </PressableScale>
      ) : null}

      {hasSort ? (
        <PressableScale
          variant="button"
          testID="active-filter-sort"
          onPress={() => onChangeFilters((prev) => ({ ...prev, sort: 'newest' }))}
          accessibilityRole="button"
          accessibilityLabel="הסר מיון"
          hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
          style={styles.pill}
        >
          <Text maxFontSizeMultiplier={1.2} style={styles.pillText}>
            {getSortLabel(filters.sort)}
          </Text>
          <Ionicons name="close" size={14} color={colors.primaryDark} />
        </PressableScale>
      ) : null}

      {hasFavorites ? (
        <PressableScale
          variant="button"
          testID="active-filter-favorites"
          onPress={() => onChangeFilters((prev) => ({ ...prev, favoritesOnly: false }))}
          accessibilityRole="button"
          accessibilityLabel="הסר סינון מועדפים"
          hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
          style={styles.pill}
        >
          <Text maxFontSizeMultiplier={1.2} style={styles.pillText}>
            מועדפים
          </Text>
          <Ionicons name="close" size={14} color={colors.primaryDark} />
        </PressableScale>
      ) : null}

      {filters.cookingTime ? (
        <PressableScale
          variant="button"
          onPress={() => onChangeFilters((prev) => ({ ...prev, cookingTime: '' }))}
          accessibilityRole="button"
          accessibilityLabel="הסר סינון זמן הכנה"
          hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
          style={styles.pill}
        >
          <Text maxFontSizeMultiplier={1.2} style={styles.pillText}>
            {getCookingTimeLabel(filters.cookingTime)}
          </Text>
          <Ionicons name="close" size={14} color={colors.primaryDark} />
        </PressableScale>
      ) : null}

      {filters.difficulty ? (
        <PressableScale
          variant="button"
          onPress={() => onChangeFilters((prev) => ({ ...prev, difficulty: '' }))}
          accessibilityRole="button"
          accessibilityLabel={`הסר סינון ${filters.difficulty}`}
          hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
          style={styles.pill}
        >
          <Text maxFontSizeMultiplier={1.2} style={styles.pillText}>
            {filters.difficulty}
          </Text>
          <Ionicons name="close" size={14} color={colors.primaryDark} />
        </PressableScale>
      ) : null}

      {filters.mainIngredient ? (
        <PressableScale
          variant="button"
          onPress={() => onChangeFilters((prev) => ({ ...prev, mainIngredient: '' }))}
          accessibilityRole="button"
          accessibilityLabel={`הסר סינון ${filters.mainIngredient}`}
          hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
          style={styles.pill}
        >
          <Text maxFontSizeMultiplier={1.2} style={styles.pillText}>
            {filters.mainIngredient}
          </Text>
          <Ionicons name="close" size={14} color={colors.primaryDark} />
        </PressableScale>
      ) : null}

      {tags.map((tag) => (
        <PressableScale
          key={tag}
          variant="button"
          onPress={() =>
            onChangeFilters((prev) => ({
              ...prev,
              tags: prev.tags.filter((t) => t !== tag),
            }))
          }
          accessibilityRole="button"
          accessibilityLabel={`הסר תגית ${tag}`}
          hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
          style={styles.pill}
        >
          <Text maxFontSizeMultiplier={1.2} style={styles.pillText}>
            #{tag}
          </Text>
          <Ionicons name="close" size={14} color={colors.primaryDark} />
        </PressableScale>
      ))}

      <PressableScale
        variant="button"
        testID="active-filters-clear-btn"
        onPress={onClearAll}
        accessibilityRole="button"
        accessibilityLabel="נקה הכל"
        hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
        style={styles.clearChip}
      >
        <Text maxFontSizeMultiplier={1.2} style={styles.clearChipText}>
          נקה הכל
        </Text>
      </PressableScale>
    </HorizontalFadeScroll>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    gap: spacing.xs,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: radii.pill,
    backgroundColor: statusColors.approvedBg,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  pillText: {
    fontSize: 12,
    ...fontStyles.bodyMedium,
    color: colors.primaryDark,
    includeFontPadding: false,
  },
  clearChip: {
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: radii.pill,
    backgroundColor: colors.surface2,
  },
  clearChipText: {
    fontSize: 12,
    ...fontStyles.bodyMedium,
    color: colors.ink2,
    includeFontPadding: false,
  },
});
