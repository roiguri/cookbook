import React from 'react';
import { ScrollView, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontFamilies, radii, spacing, statusColors } from '@/theme';
import { PressableScale } from '@/components/ui';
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
  const tags = Array.isArray(filters.tags) ? filters.tags : [];
  const hasAny =
    hasFavorites ||
    Boolean(filters.cookingTime) ||
    Boolean(filters.difficulty) ||
    Boolean(filters.mainIngredient) ||
    tags.length > 0;

  if (!hasAny) return null;

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={[styles.row, contentContainerStyle]}
    >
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
    </ScrollView>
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
    fontFamily: fontFamilies.bodyMedium,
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
    fontFamily: fontFamilies.bodyMedium,
    color: colors.ink2,
    includeFontPadding: false,
  },
});
