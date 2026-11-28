import React, { useEffect, useMemo, useState } from 'react';
import { I18nManager, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontStyles, radii, spacing, statusColors, typeScale } from '@/theme';
import { ModalSheet, PressableScale } from '@/components/ui';
import type { TocCategorySection, TocRecipeEntry } from '@/services/pdf/pdf-service';

export interface TocDrawerProps {
  visible: boolean;
  sections: TocCategorySection[];
  currentPage: number;
  totalPages: number;
  onSelectPage: (pageNumber: number) => void;
  onClose: () => void;
}

interface FilteredCategorySection {
  section: TocCategorySection;
  recipes: TocRecipeEntry[];
}

export function TocDrawer({
  visible,
  sections,
  currentPage,
  totalPages,
  onSelectPage,
  onClose,
}: TocDrawerProps) {
  const insets = useSafeAreaInsets();
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsedByName, setCollapsedByName] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!visible) {
      setSearchQuery('');
    }
  }, [visible]);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const isSearching = normalizedQuery.length > 0;

  const filteredSections = useMemo<FilteredCategorySection[]>(() => {
    if (!isSearching) {
      return sections.map((section) => ({ section, recipes: section.recipes }));
    }

    const results: FilteredCategorySection[] = [];
    for (const section of sections) {
      const catMatches = section.name.toLowerCase().includes(normalizedQuery);
      const matchingRecipes = section.recipes.filter(
        (recipe) => catMatches || recipe.name.toLowerCase().includes(normalizedQuery),
      );
      if (catMatches || matchingRecipes.length > 0) {
        results.push({
          section,
          recipes: catMatches ? section.recipes : matchingRecipes,
        });
      }
    }
    return results;
  }, [sections, isSearching, normalizedQuery]);

  const toggleCategoryCollapse = (categoryName: string) => {
    Haptics.selectionAsync().catch(() => {});
    setCollapsedByName((prev) => ({
      ...prev,
      [categoryName]: !prev[categoryName],
    }));
  };

  const handleJump = (pageNumber: number) => {
    Haptics.selectionAsync().catch(() => {});
    onSelectPage(pageNumber);
    onClose();
  };

  const collapsedChevronName = I18nManager.isRTL ? 'chevron-back' : 'chevron-forward';

  return (
    <ModalSheet
      visible={visible}
      testID="grandma-toc-drawer"
      closeTestID="grandma-toc-close-btn"
      title="תוכן עניינים"
      subtitle={`${sections.length} פרקים · ${totalPages} עמודים`}
      headerTone="surface2"
      size="full"
      expandable
      initialHeightRatio={0.78}
      scrollable={false}
      bodyPadding={false}
      onClose={onClose}
    >
      <View style={styles.sheetBody}>
        {/* Pinned Search Bar */}
        <View style={styles.searchWrap}>
          <View style={styles.searchField}>
            <Ionicons name="search-outline" size={18} color={colors.ink3} />
            <TextInput
              testID="grandma-toc-search-input"
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="חיפוש מתכון או קטגוריה..."
              placeholderTextColor={colors.ink4}
              returnKeyType="search"
              autoCorrect={false}
              style={styles.searchInput}
            />
            {searchQuery.length > 0 ? (
              <PressableScale
                variant="icon"
                hitSlop={11}
                onPress={() => setSearchQuery('')}
                accessibilityRole="button"
                accessibilityLabel="נקה חיפוש"
                style={styles.clearBtn}
              >
                <Ionicons name="close-circle" size={18} color={colors.ink3} />
              </PressableScale>
            ) : null}
          </View>
        </View>

        {/* 2-Level Collapsible Category & Recipe Tree */}
        <ScrollView
          nestedScrollEnabled
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          style={styles.listScroll}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom + spacing.lg, spacing.xl) },
          ]}
        >
          {filteredSections.length === 0 ? (
            <View style={styles.emptyBox}>
              <Ionicons name="search-outline" size={28} color={colors.ink4} />
              <Text style={styles.emptyText}>לא נמצאו מתכונים או קטגוריות תואמות</Text>
            </View>
          ) : (
            filteredSections.map(({ section, recipes }) => {
              const isActiveCategory =
                currentPage >= section.startPage && currentPage <= section.endPage;
              const isExpanded = isSearching ? true : !collapsedByName[section.name];
              const hasRecipes = recipes.length > 0;

              return (
                <View key={`${section.index}-${section.name}`} style={styles.categoryBlock}>
                  <View
                    style={[
                      styles.categoryHeaderRow,
                      isActiveCategory && styles.categoryHeaderActive,
                    ]}
                  >
                    {hasRecipes ? (
                      <PressableScale
                        variant="icon"
                        hitSlop={7}
                        onPress={() => toggleCategoryCollapse(section.name)}
                        accessibilityRole="button"
                        accessibilityLabel={isExpanded ? 'כווץ קטגוריה' : 'הרחב קטגוריה'}
                        style={styles.chevronBtn}
                      >
                        <Ionicons
                          name={isExpanded ? 'chevron-down' : collapsedChevronName}
                          size={16}
                          color={isActiveCategory ? colors.primaryDark : colors.ink3}
                        />
                      </PressableScale>
                    ) : (
                      <View style={styles.chevronSpacer} />
                    )}

                    <PressableScale
                      variant="button"
                      testID={`grandma-toc-category-${section.index}`}
                      onPress={() => handleJump(section.startPage)}
                      accessibilityRole="button"
                      accessibilityLabel={`${section.name}, עמודים ${section.startPage} עד ${section.endPage}`}
                      style={styles.categoryJumpBtn}
                    >
                      <Text
                        style={[styles.categoryName, isActiveCategory && styles.categoryNameActive]}
                        numberOfLines={1}
                      >
                        {section.name}
                      </Text>
                      <View
                        style={[styles.rangeBadge, isActiveCategory && styles.rangeBadgeActive]}
                      >
                        <Text
                          style={[styles.rangeText, isActiveCategory && styles.rangeTextActive]}
                          maxFontSizeMultiplier={1.2}
                        >
                          {`${section.startPage}–${section.endPage}`}
                        </Text>
                      </View>
                    </PressableScale>
                  </View>

                  {hasRecipes && isExpanded ? (
                    <View style={styles.recipeList}>
                      {recipes.map((recipe) => {
                        const isActiveRecipe = recipe.page === currentPage;
                        return (
                          <PressableScale
                            key={`${section.index}-${recipe.name}-${recipe.page}`}
                            variant="button"
                            testID={`grandma-toc-item-${recipe.page}`}
                            onPress={() => handleJump(recipe.page)}
                            accessibilityRole="button"
                            accessibilityLabel={`${recipe.name}, עמוד ${recipe.page}`}
                            style={[styles.recipeRow, isActiveRecipe && styles.recipeRowActive]}
                          >
                            <Text
                              style={[styles.recipeName, isActiveRecipe && styles.recipeNameActive]}
                              numberOfLines={2}
                            >
                              {recipe.name}
                            </Text>
                            <View
                              style={[styles.pageBadge, isActiveRecipe && styles.pageBadgeActive]}
                            >
                              <Text
                                style={[
                                  styles.pageBadgeText,
                                  isActiveRecipe && styles.pageBadgeTextActive,
                                ]}
                                maxFontSizeMultiplier={1.2}
                              >
                                {String(recipe.page)}
                              </Text>
                            </View>
                          </PressableScale>
                        );
                      })}
                    </View>
                  ) : null}
                </View>
              );
            })
          )}
        </ScrollView>
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  sheetBody: {
    flex: 1,
  },
  searchWrap: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface0,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  searchField: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface1,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    paddingHorizontal: spacing.md,
    minHeight: 42,
  },
  searchInput: {
    flex: 1,
    ...fontStyles.body,
    fontSize: typeScale.step0,
    color: colors.ink,
    textAlign: 'right',
    writingDirection: 'rtl',
    paddingVertical: spacing.sm,
    includeFontPadding: false,
  },
  clearBtn: {
    padding: 2,
  },
  listScroll: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    gap: spacing.xs,
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing['2xl'],
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  emptyText: {
    ...fontStyles.body,
    fontSize: typeScale.step0,
    color: colors.ink3,
    textAlign: 'center',
  },
  categoryBlock: {
    marginBottom: spacing.xs,
  },
  categoryHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radii.md,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.hairline,
    paddingVertical: 4,
    paddingHorizontal: spacing.xs,
    gap: spacing.xs,
  },
  categoryHeaderActive: {
    backgroundColor: statusColors.approvedBg,
    borderColor: colors.primary,
  },
  chevronBtn: {
    width: 30,
    height: 30,
    borderRadius: radii.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chevronSpacer: {
    width: 8,
  },
  categoryJumpBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    paddingEnd: spacing.xs,
    gap: spacing.sm,
  },
  categoryName: {
    flex: 1,
    ...fontStyles.bodyBold,
    fontSize: typeScale.step0,
    color: colors.ink,
    textAlign: 'left',
    includeFontPadding: false,
  },
  categoryNameActive: {
    color: colors.primaryDark,
  },
  rangeBadge: {
    backgroundColor: colors.surface0,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.hairline,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
  },
  rangeBadgeActive: {
    borderColor: colors.primary,
  },
  rangeText: {
    ...fontStyles.bodyMedium,
    fontSize: typeScale.stepMinus1,
    color: colors.ink3,
    includeFontPadding: false,
  },
  rangeTextActive: {
    color: colors.primaryDark,
  },
  recipeList: {
    paddingStart: spacing.lg,
    paddingTop: spacing.xs,
    gap: 2,
  },
  recipeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 9,
    paddingHorizontal: spacing.md,
    borderRadius: radii.sm,
    gap: spacing.sm,
  },
  recipeRowActive: {
    backgroundColor: colors.primary,
  },
  recipeName: {
    flex: 1,
    ...fontStyles.body,
    fontSize: typeScale.step0,
    color: colors.ink2,
    textAlign: 'left',
    includeFontPadding: false,
  },
  recipeNameActive: {
    ...fontStyles.bodyBold,
    color: colors.buttonColor,
  },
  pageBadge: {
    minWidth: 28,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radii.pill,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageBadgeActive: {
    backgroundColor: colors.primaryDark,
  },
  pageBadgeText: {
    ...fontStyles.bodyMedium,
    fontSize: typeScale.stepMinus1,
    color: colors.ink3,
    includeFontPadding: false,
  },
  pageBadgeTextActive: {
    color: colors.buttonColor,
  },
});
