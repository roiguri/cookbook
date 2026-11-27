import React, { forwardRef } from 'react';
import { StyleSheet, Text, TextInput, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontStyles, radii, spacing, typeScale } from '@/theme';
import { PressableScale } from '@/components/ui';

export interface SearchFilterBarProps {
  value: string;
  onChangeText: (text: string) => void;
  onClear?: () => void;
  placeholder: string;
  activeFilterCount: number;
  onOpenFilters: () => void;
  searchTestID?: string;
  clearTestID?: string;
  filterTestID?: string;
  filterAccessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Shared pill search input + compact 44x44 icon-only filter button with corner
 * active-count badge, used across Categories and My Recipes.
 */
export const SearchFilterBar = forwardRef<TextInput, SearchFilterBarProps>(function SearchFilterBar(
  {
    value,
    onChangeText,
    onClear,
    placeholder,
    activeFilterCount,
    onOpenFilters,
    searchTestID,
    clearTestID,
    filterTestID,
    filterAccessibilityLabel,
    style,
  },
  ref,
) {
  const resolvedFilterLabel =
    filterAccessibilityLabel ??
    (activeFilterCount > 0 ? `סינון מתכונים (${activeFilterCount} פעילים)` : 'סינון מתכונים');

  return (
    <View style={[styles.searchRow, style]}>
      <View style={styles.searchBox}>
        <Ionicons name="search-outline" size={18} color={colors.ink3} />
        <TextInput
          ref={ref}
          testID={searchTestID}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.ink4}
          autoCorrect={false}
          returnKeyType="search"
          style={styles.searchInput}
        />
        {value.length > 0 ? (
          <PressableScale
            variant="icon"
            testID={clearTestID}
            accessibilityRole="button"
            accessibilityLabel="נקה חיפוש"
            hitSlop={11}
            onPress={onClear ?? (() => onChangeText(''))}
            style={styles.clearSearchBtn}
          >
            <Ionicons name="close-circle" size={18} color={colors.ink3} />
          </PressableScale>
        ) : null}
      </View>

      <PressableScale
        variant="icon"
        testID={filterTestID}
        accessibilityRole="button"
        accessibilityLabel={resolvedFilterLabel}
        hitSlop={4}
        onPress={onOpenFilters}
        style={[styles.filterBtn, activeFilterCount > 0 && styles.filterBtnActive]}
      >
        <Ionicons
          name="options-outline"
          size={20}
          color={activeFilterCount > 0 ? colors.buttonColor : colors.primaryDark}
        />
        {activeFilterCount > 0 ? (
          <View style={styles.filterCountBadge}>
            <Text style={styles.filterCountText} allowFontScaling={false}>
              {activeFilterCount}
            </Text>
          </View>
        ) : null}
      </PressableScale>
    </View>
  );
});

const styles = StyleSheet.create({
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.surface1,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    paddingHorizontal: spacing.md,
    minHeight: 44,
  },
  searchInput: {
    flex: 1,
    fontSize: typeScale.step0,
    ...fontStyles.body,
    color: colors.ink,
    paddingVertical: 8,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  clearSearchBtn: {
    padding: 2,
  },
  filterBtn: {
    width: 44,
    height: 44,
    borderRadius: radii.pill,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  filterBtnActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  filterCountBadge: {
    position: 'absolute',
    top: -4,
    end: -4,
    minWidth: 19,
    height: 19,
    borderRadius: radii.pill,
    backgroundColor: colors.primaryDark,
    borderWidth: 1.5,
    borderColor: colors.surface0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  filterCountText: {
    fontSize: 10.5,
    ...fontStyles.bodyBold,
    color: colors.buttonColor,
    includeFontPadding: false,
  },
});
