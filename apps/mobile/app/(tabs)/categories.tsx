import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { FilterUtils } from '@cookbook/core/filter-utils';
import { CATEGORY_IDS, CATEGORY_MAP } from '@cookbook/core/recipe-model';
import { colors, fontStyles, radii, spacing, typeScale } from '@/theme';
import {
  Button,
  Chip,
  ConfirmDialog,
  EmptyState,
  HorizontalFadeScroll,
  PressableScale,
  useToast,
} from '@/components/ui';
import {
  ActiveFilterChipsBar,
  EMPTY_FILTERS,
  FilterSheet,
  RecipeCard,
  RecipeCardSkeleton,
  countActiveFilters,
  type RecipeFilters,
} from '@/components/browse';
import { RecipeService, type RecipeDoc } from '@/services/recipes/recipe-service';
import { RecipeSearchService } from '@/services/recipes/recipe-search-service';
import { FavoritesService } from '@/services/users/favorites-service';
import { ActiveMealService } from '@/services/meals/active-meal-service';
import { useSession } from '@/context/SessionContext';

const PAGE_SIZE = 12;

function firstParam(val: string | string[] | undefined): string {
  if (Array.isArray(val)) return val[0] || '';
  return typeof val === 'string' ? val : '';
}

function normalizeCategoryParam(raw: string): string {
  if (!raw || raw === 'all') return 'all';
  return CATEGORY_IDS.includes(raw) ? raw : 'all';
}

export default function CategoriesScreen() {
  const params = useLocalSearchParams<{
    category?: string | string[];
    q?: string | string[];
    favorites?: string | string[];
    focusSearch?: string | string[];
  }>();

  const { user, role, isAuthenticated } = useSession();
  const { showToast } = useToast();
  const insets = useSafeAreaInsets();

  const initialCategory = normalizeCategoryParam(firstParam(params.category));
  const initialQuery = firstParam(params.q);
  const initialFavorites = firstParam(params.favorites) === 'true' && isAuthenticated;

  const [selectedCategory, setSelectedCategory] = useState<string>(initialCategory);
  const [searchInput, setSearchInput] = useState<string>(initialQuery);
  const [debouncedQuery, setDebouncedQuery] = useState<string>(initialQuery);
  const [filters, setFilters] = useState<RecipeFilters>({
    ...EMPTY_FILTERS,
    tags: [],
    favoritesOnly: initialFavorites,
  });

  const [baseRecipes, setBaseRecipes] = useState<RecipeDoc[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [filterSheetVisible, setFilterSheetVisible] = useState<boolean>(false);
  const [loginPromptVisible, setLoginPromptVisible] = useState<boolean>(false);
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_SIZE);

  const searchInputRef = useRef<TextInput>(null);
  const categoryScrollRef = useRef<ScrollView>(null);
  const chipLayoutsRef = useRef<Record<string, { x: number; width: number }>>({});
  const chipViewportWidthRef = useRef<number>(0);
  const chipContentWidthRef = useRef<number>(0);
  const favoriteIdsRef = useRef<string[]>([]);
  favoriteIdsRef.current = favoriteIds;
  const requestSeqRef = useRef<number>(0);
  const prevAuthRef = useRef<boolean>(isAuthenticated);
  const prevUidRef = useRef<string | null>(user?.uid || null);
  const prevParamsRef = useRef({
    category: firstParam(params.category),
    q: firstParam(params.q),
    favorites: firstParam(params.favorites),
    focusSearch: firstParam(params.focusSearch),
  });

  // Sync incoming route params (?category=<id>&q=<query>&favorites=true&focusSearch=...)
  useEffect(() => {
    const nextCategoryRaw = firstParam(params.category);
    const nextQ = firstParam(params.q);
    const nextFav = firstParam(params.favorites);
    const nextFocus = firstParam(params.focusSearch);

    const prev = prevParamsRef.current;

    if (nextCategoryRaw !== prev.category) {
      setSelectedCategory(normalizeCategoryParam(nextCategoryRaw));
    }

    if (nextQ !== prev.q) {
      setSearchInput(nextQ);
      setDebouncedQuery(nextQ);
    }

    if (nextFav !== prev.favorites) {
      const wantFav = nextFav === 'true' && isAuthenticated;
      setFilters((curr) => ({ ...curr, favoritesOnly: wantFav }));
    }

    if (nextFocus && nextFocus !== prev.focusSearch) {
      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 150);
    }

    prevParamsRef.current = {
      category: nextCategoryRaw,
      q: nextQ,
      favorites: nextFav,
      focusSearch: nextFocus,
    };
  }, [params.category, params.q, params.favorites, params.focusSearch, isAuthenticated]);

  // Focus search input on initial mount if navigated from Home hero search
  useEffect(() => {
    if (firstParam(params.focusSearch)) {
      const timer = setTimeout(() => {
        searchInputRef.current?.focus();
      }, 180);
      return () => clearTimeout(timer);
    }
  }, []);

  // Reset search & favorites filter cleanly on sign-in, sign-out, or account switch
  useEffect(() => {
    const wasAuth = prevAuthRef.current;
    const prevUid = prevUidRef.current;
    const nextUid = user?.uid || null;
    prevAuthRef.current = isAuthenticated;
    prevUidRef.current = nextUid;

    if (prevUid !== nextUid) {
      setSearchInput('');
      setDebouncedQuery('');
      prevParamsRef.current.q = '';
      if (wasAuth && !isAuthenticated) {
        FavoritesService.clearCache();
        setFavoriteIds([]);
      }
      setFilters((prev) => (prev.favoritesOnly ? { ...prev, favoritesOnly: false } : prev));
    }
  }, [isAuthenticated, user?.uid]);

  // Debounce live typing (instant when cleared)
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (!trimmed) {
      setDebouncedQuery('');
      return;
    }
    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput);
    }, 220);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Load favorites for signed-in user
  const loadFavorites = useCallback(async () => {
    if (!isAuthenticated || !user?.uid) {
      setFavoriteIds([]);
      return;
    }
    try {
      const ids = await FavoritesService.getFavoriteIds(user.uid);
      setFavoriteIds(ids);
    } catch {
      // Keep current list on transient error
    }
  }, [isAuthenticated, user?.uid]);

  useEffect(() => {
    void loadFavorites();
  }, [loadFavorites]);

  // Subscribe to cross-screen favorite broadcasts
  useEffect(() => {
    return FavoritesService.subscribeFavoriteChanges(({ recipeId, isFavorite, userId }) => {
      if (!user?.uid || userId !== user.uid) return;
      setFavoriteIds((prev) => {
        const next = new Set(prev);
        if (isFavorite) next.add(recipeId);
        else next.delete(recipeId);
        return Array.from(next);
      });
    });
  }, [user?.uid]);

  // Race-condition-safe recipe loader using monotonic request counter
  const fetchRecipes = useCallback(
    async (opts?: { silent?: boolean }) => {
      const reqId = ++requestSeqRef.current;
      if (!opts?.silent) setLoading(true);

      const queryText = debouncedQuery.trim();
      try {
        let fetched: RecipeDoc[];
        if (queryText) {
          const { recipes } = await RecipeSearchService.searchUnified(queryText, {
            role,
            uid: user?.uid || null,
            category: selectedCategory,
          });
          fetched = recipes;
        } else {
          fetched = await RecipeService.listPublished(
            selectedCategory !== 'all' ? { category: selectedCategory } : {},
          );
        }

        // Discard stale responses from earlier rapid category/search switches
        if (reqId !== requestSeqRef.current) return;
        setBaseRecipes(fetched);
      } catch {
        if (reqId !== requestSeqRef.current) return;
        setBaseRecipes([]);
      } finally {
        if (reqId === requestSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [debouncedQuery, role, user?.uid, selectedCategory],
  );

  useEffect(() => {
    void fetchRecipes();
  }, [fetchRecipes]);

  useFocusEffect(
    useCallback(() => {
      if (isAuthenticated && user?.uid) {
        void loadFavorites();
      }
    }, [isAuthenticated, user?.uid, loadFavorites]),
  );

  // Apply multi-facet filters via `@cookbook/core/filter-utils` FilterUtils.applyFilters
  const filteredRecipes = useMemo(() => {
    const safeFilters: RecipeFilters = {
      ...filters,
      favoritesOnly: isAuthenticated ? filters.favoritesOnly : false,
    };
    return (FilterUtils as any).applyFilters(baseRecipes, safeFilters, favoriteIds) as RecipeDoc[];
  }, [baseRecipes, filters, favoriteIds, isAuthenticated]);

  // Reset pagination whenever category, query, or filters change
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [selectedCategory, debouncedQuery, filters]);

  const paginatedRecipes = useMemo(
    () => filteredRecipes.slice(0, visibleCount),
    [filteredRecipes, visibleCount],
  );

  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);
  const activeFilterCount = useMemo(
    () =>
      countActiveFilters({
        ...filters,
        favoritesOnly: isAuthenticated ? filters.favoritesOnly : false,
      }),
    [filters, isAuthenticated],
  );

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([fetchRecipes({ silent: true }), loadFavorites()]);
    } finally {
      setRefreshing(false);
    }
  }, [fetchRecipes, loadFavorites]);

  const handleSelectCategory = useCallback((catId: string) => {
    setSelectedCategory(catId);
    prevParamsRef.current.category = catId === 'all' ? '' : catId;
    router.setParams({ category: catId === 'all' ? '' : catId });
  }, []);

  const handleClearSearch = useCallback(() => {
    setSearchInput('');
    setDebouncedQuery('');
    prevParamsRef.current.q = '';
    router.setParams({ q: '' });
  }, []);

  const handleResetAll = useCallback(() => {
    setSelectedCategory('all');
    setSearchInput('');
    setDebouncedQuery('');
    setFilters({ ...EMPTY_FILTERS, tags: [] });
    prevParamsRef.current.category = '';
    prevParamsRef.current.q = '';
    prevParamsRef.current.favorites = '';
    router.setParams({ category: '', q: '', favorites: '' });
  }, []);

  const scrollSelectedChipIntoView = useCallback((catId: string, animated = true) => {
    const layout = chipLayoutsRef.current[catId];
    const viewportW = chipViewportWidthRef.current;
    const contentW = chipContentWidthRef.current;
    if (!layout || viewportW <= 0 || contentW <= viewportW) return;
    const maxScroll = Math.max(0, contentW - viewportW);
    const targetX = Math.max(0, Math.min(maxScroll, layout.x - (viewportW - layout.width) / 2));
    categoryScrollRef.current?.scrollTo({ x: targetX, animated });
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      scrollSelectedChipIntoView(selectedCategory, true);
    }, 60);
    return () => clearTimeout(timer);
  }, [selectedCategory, scrollSelectedChipIntoView]);

  const handlePressRecipe = useCallback((recipe: RecipeDoc) => {
    router.push(`/recipe/${recipe.id}`);
  }, []);

  const handleToggleFavorite = useCallback(
    (recipe: RecipeDoc) => {
      if (!isAuthenticated || !user?.uid) {
        setLoginPromptVisible(true);
        return;
      }
      void FavoritesService.toggleFavorite(user.uid, recipe.id, favoriteIdsRef.current).catch(
        () => {
          showToast('לא ניתן לעדכן מועדפים כרגע. נסה שוב.', 'error');
        },
      );
    },
    [isAuthenticated, user?.uid, showToast],
  );

  const handleAddToMeal = useCallback(
    (recipe: RecipeDoc) => {
      if (!isAuthenticated || !user?.uid) {
        setLoginPromptVisible(true);
        return;
      }
      void ActiveMealService.addToMeal(user.uid, recipe.id)
        .then((res) => {
          if (res.success) {
            showToast('המתכון נוסף לארוחה שלך בהצלחה', 'success');
          } else if (res.reason === 'duplicate') {
            showToast('המתכון כבר נמצא בארוחה שלך', 'info');
          } else {
            showToast('שגיאה בהוספת המתכון לארוחה', 'error');
          }
        })
        .catch(() => {
          showToast('שגיאה בהוספת המתכון לארוחה', 'error');
        });
    },
    [isAuthenticated, user?.uid, showToast],
  );

  const handleLoadMore = useCallback(() => {
    if (visibleCount < filteredRecipes.length) {
      setVisibleCount((prev) => Math.min(prev + PAGE_SIZE, filteredRecipes.length));
    }
  }, [visibleCount, filteredRecipes.length]);

  const renderRecipeItem = useCallback(
    ({ item }: { item: RecipeDoc }) => (
      <View style={styles.gridCell}>
        <RecipeCard
          recipe={item}
          isFavorite={favoriteSet.has(item.id)}
          showFavorite
          showAddToMeal={isAuthenticated}
          onPress={handlePressRecipe}
          onToggleFavorite={handleToggleFavorite}
          onAddToMeal={handleAddToMeal}
          style={styles.cardFill}
        />
      </View>
    ),
    [favoriteSet, isAuthenticated, handlePressRecipe, handleToggleFavorite, handleAddToMeal],
  );

  const renderFooter = () => {
    if (loading || filteredRecipes.length === 0) return null;
    const hasMore = visibleCount < filteredRecipes.length;
    return (
      <View style={styles.footer}>
        <Text style={styles.footerCount}>
          מציג {paginatedRecipes.length} מתוך {filteredRecipes.length} מתכונים
        </Text>
        {hasMore ? (
          <Button
            label="טען עוד מתכונים"
            variant="secondary"
            size="sm"
            onPress={handleLoadMore}
            testID="categories-load-more-btn"
          />
        ) : null}
      </View>
    );
  };

  const renderEmpty = () => {
    if (loading) {
      return (
        <View style={styles.skeletonGrid}>
          {[0, 1].map((row) => (
            <View key={row} style={styles.skeletonRow}>
              {[0, 1].map((col) => (
                <View key={col} style={styles.gridCell}>
                  <RecipeCardSkeleton style={styles.cardFill} />
                </View>
              ))}
            </View>
          ))}
        </View>
      );
    }

    return (
      <EmptyState
        testID="categories-empty-state"
        icon="search-outline"
        title="לא נמצאו מתכונים"
        subtitle="נסה לשנות את הקריטריונים או החיפוש"
        actionLabel="אפס הכל"
        onAction={handleResetAll}
        actionTestID="categories-empty-reset-btn"
      />
    );
  };

  return (
    <View
      testID="categories-screen"
      style={[styles.screen, { paddingTop: Math.max(insets.top, spacing.sm) + spacing.xs }]}
    >
      {/* Search + Compact Filter Controls */}
      <View style={styles.controlsWrap}>
        <View style={styles.searchRow}>
          <View style={styles.searchBox}>
            <Ionicons name="search-outline" size={18} color={colors.ink3} />
            <TextInput
              ref={searchInputRef}
              testID="categories-search-input"
              value={searchInput}
              onChangeText={setSearchInput}
              placeholder="חיפוש מתכונים או תגיות..."
              placeholderTextColor={colors.ink4}
              returnKeyType="search"
              style={styles.searchInput}
            />
            {searchInput.length > 0 ? (
              <PressableScale
                variant="icon"
                testID="categories-search-clear"
                accessibilityRole="button"
                accessibilityLabel="נקה חיפוש"
                hitSlop={11}
                onPress={handleClearSearch}
                style={styles.clearSearchBtn}
              >
                <Ionicons name="close-circle" size={18} color={colors.ink3} />
              </PressableScale>
            ) : null}
          </View>

          <PressableScale
            variant="icon"
            testID="filter-open-btn"
            accessibilityRole="button"
            accessibilityLabel={
              activeFilterCount > 0
                ? `סינון מתכונים (${activeFilterCount} פעילים)`
                : 'סינון מתכונים'
            }
            hitSlop={4}
            onPress={() => setFilterSheetVisible(true)}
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

        {/* Single-Line Horizontal RTL Category Filter Chips */}
        <HorizontalFadeScroll
          ref={categoryScrollRef}
          testID="category-chips-scroll"
          contentContainerStyle={styles.categoryChipsScroll}
          onLayout={(e) => {
            chipViewportWidthRef.current = e.nativeEvent.layout.width;
            scrollSelectedChipIntoView(selectedCategory, false);
          }}
          onContentSizeChange={(w) => {
            chipContentWidthRef.current = w;
            scrollSelectedChipIntoView(selectedCategory, false);
          }}
        >
          <View
            onLayout={(e) => {
              chipLayoutsRef.current.all = {
                x: e.nativeEvent.layout.x,
                width: e.nativeEvent.layout.width,
              };
              if (selectedCategory === 'all') {
                scrollSelectedChipIntoView('all', false);
              }
            }}
          >
            <Chip
              label="כל הקטגוריות"
              selected={selectedCategory === 'all'}
              onPress={() => handleSelectCategory('all')}
              testID="category-chip-all"
              style={styles.compactCategoryChip}
            />
          </View>
          {CATEGORY_IDS.map((catId) => (
            <View
              key={catId}
              onLayout={(e) => {
                chipLayoutsRef.current[catId] = {
                  x: e.nativeEvent.layout.x,
                  width: e.nativeEvent.layout.width,
                };
                if (selectedCategory === catId) {
                  scrollSelectedChipIntoView(catId, false);
                }
              }}
            >
              <Chip
                label={CATEGORY_MAP[catId] || catId}
                selected={selectedCategory === catId}
                onPress={() => handleSelectCategory(catId)}
                testID={`category-chip-${catId}`}
                style={styles.compactCategoryChip}
              />
            </View>
          ))}
        </HorizontalFadeScroll>

        <ActiveFilterChipsBar
          filters={filters}
          showFavoritesPill={isAuthenticated}
          onChangeFilters={(updater) =>
            setFilters((prev) => {
              const next = updater(prev);
              if (prev.favoritesOnly && !next.favoritesOnly) {
                prevParamsRef.current.favorites = '';
                router.setParams({ favorites: '' });
              }
              return next;
            })
          }
          onClearAll={() => {
            setFilters({ ...EMPTY_FILTERS, tags: [] });
            prevParamsRef.current.favorites = '';
            router.setParams({ favorites: '' });
          }}
          contentContainerStyle={styles.activeFiltersScroll}
        />
      </View>

      {/* Virtualized Recipe Grid */}
      <FlatList
        testID="recipe-list"
        data={loading ? [] : paginatedRecipes}
        renderItem={renderRecipeItem}
        keyExtractor={(item) => item.id}
        numColumns={2}
        columnWrapperStyle={styles.gridRow}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        onEndReached={handleLoadMore}
        onEndReachedThreshold={0.4}
        ListEmptyComponent={renderEmpty}
        ListFooterComponent={renderFooter}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              void handleRefresh();
            }}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      />

      <FilterSheet
        visible={filterSheetVisible}
        recipes={baseRecipes}
        currentFilters={filters}
        favoriteIds={favoriteIds}
        isAuthenticated={isAuthenticated}
        onApply={(next) => setFilters(next)}
        onClear={() => setFilters({ ...EMPTY_FILTERS, tags: [] })}
        onClose={() => setFilterSheetVisible(false)}
      />

      <ConfirmDialog
        visible={loginPromptVisible}
        title="התחברו כדי לשמור מתכונים מועדפים"
        message="כדי לשמור מתכונים למועדפים ולחזור אליהם בקלות במטבח, יש להתחבר לחשבון."
        confirmLabel="התחברות"
        cancelLabel="ביטול"
        onConfirm={() => {
          setLoginPromptVisible(false);
          router.push('/auth');
        }}
        onCancel={() => setLoginPromptVisible(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.surface0,
  },
  controlsWrap: {
    gap: 8,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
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
  categoryChipsScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    gap: 6,
    paddingVertical: 2,
  },
  compactCategoryChip: {
    paddingVertical: 5,
    paddingHorizontal: 10,
  },
  activeFiltersScroll: {
    paddingHorizontal: spacing.lg,
  },
  listContent: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    gap: spacing.sm,
    paddingBottom: spacing['2xl'],
    flexGrow: 1,
  },
  gridRow: {
    gap: spacing.sm,
    justifyContent: 'space-between',
  },
  gridCell: {
    flex: 1,
    maxWidth: '48.5%',
  },
  cardFill: {
    flex: 1,
  },
  footer: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingTop: spacing.md,
    paddingBottom: spacing.lg,
  },
  footerCount: {
    fontSize: typeScale.stepMinus1,
    ...fontStyles.bodyMedium,
    color: colors.ink3,
    includeFontPadding: false,
  },
  skeletonGrid: {
    gap: spacing.sm,
  },
  skeletonRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'space-between',
  },
});
