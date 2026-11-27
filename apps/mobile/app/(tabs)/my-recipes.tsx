import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { FilterUtils } from '@cookbook/core/filter-utils';
import { CATEGORY_IDS } from '@cookbook/core/recipe-model';
import { buildLibraryViews, LIBRARY_VIEW } from '@cookbook/core/recipe-utils/library-views';
import { getLocalizedCategoryName } from '@cookbook/core/recipe-utils/recipe-data-utils';
import { colors, fontStyles, radii, spacing, statusColors, typeScale } from '@/theme';
import {
  Chip,
  EmptyState,
  FloatingActionButton,
  HorizontalFadeScroll,
  PressableScale,
  Skeleton,
  useToast,
} from '@/components/ui';
import {
  ActiveFilterChipsBar,
  EMPTY_FILTERS,
  FilterSheet,
  RecipeCard,
  RecipeCardSkeleton,
  SearchFilterBar,
  countActiveFilters,
  type RecipeFilters,
} from '@/components/browse';
import { StatusBadge } from '@/components/library';
import { useSession } from '@/context/SessionContext';
import { captureError } from '@/services/logger';
import { ActiveMealService } from '@/services/meals/active-meal-service';
import { RecipeService, type RecipeDoc } from '@/services/recipes/recipe-service';
import { RecipeShareService } from '@/services/recipes/recipe-share-service';
import { RecipeSubmissionService } from '@/services/recipes/recipe-submission-service';
import { FavoritesService } from '@/services/users/favorites-service';

type LibraryViewId = 'all' | 'mine' | 'saved' | 'shared' | 'to-try';

interface LibraryRecipe {
  id: string;
  name: string;
  category: string;
  prepTime?: number;
  waitTime?: number;
  difficulty?: string;
  mainIngredient?: string;
  tags?: string[];
  images?: any[];
  authorId?: string | null;
  visibility?: 'private' | 'published';
  stage?: 'to-try' | 'tested';
  creationTime?: any;
  submissionStatus?: string;
  rejectionReason?: string | null;
  ownView?: boolean;
  sharedBy?: { uid: string; name: string };
  sharedAt?: any;
  [key: string]: any;
}

interface ViewCopyConfig {
  label: string;
  testID: string;
  emptyTitle: string;
  emptyText: string;
  toBook?: boolean;
}

const VALID_VIEWS = new Set<string>(Object.values(LIBRARY_VIEW));

const VIEW_CONFIGS: Record<LibraryViewId, ViewCopyConfig> = {
  all: {
    label: 'הכל',
    testID: 'library-chip-all',
    emptyTitle: 'הספרייה עדיין ריקה',
    emptyText: 'כתבו מתכון משלכם, או שמרו מתכון מהספר המשפחתי בלחיצה על הלב.',
  },
  mine: {
    label: 'המתכונים שלי',
    testID: 'library-chip-mine',
    emptyTitle: 'עוד לא כתבתם מתכונים',
    emptyText: 'כתבו מתכון משלכם, או ייבאו אחד מקישור או מתמונה.',
  },
  saved: {
    label: 'שמרתי',
    testID: 'library-chip-saved',
    emptyTitle: 'עוד לא שמרתם מתכונים',
    emptyText: 'לחצו על הלב בכרטיס של מתכון כדי לשמור אותו כאן.',
    toBook: true,
  },
  shared: {
    label: 'שותפו איתי',
    testID: 'library-chip-shared',
    emptyTitle: 'עוד לא שיתפו איתכם מתכונים',
    emptyText: 'כשמישהו מהמשפחה ישתף איתכם מתכון פרטי, הוא יופיע כאן.',
    toBook: true,
  },
  'to-try': {
    label: 'לנסות',
    testID: 'library-chip-to-try',
    emptyTitle: 'אין כאן מתכונים לנסות',
    emptyText:
      'מצאתם מתכון באתר, בספר או על פתק? הוסיפו אותו בטופס המתכון החדש — אפשר לייבא מקישור או מתמונה — והוא יחכה כאן עד שתנסו.',
  },
};

const SCOPE_ORDER: LibraryViewId[] = ['all', 'mine', 'saved', 'shared', 'to-try'];

// Type-safe wrapper matching runtime signature buildLibraryViews(mine, saved, shared) in @cookbook/core
const computeLibraryViews = buildLibraryViews as unknown as (
  mine?: LibraryRecipe[],
  saved?: LibraryRecipe[],
  shared?: LibraryRecipe[],
) => Record<LibraryViewId, LibraryRecipe[]>;

function normalizeLibraryRecipe(recipe: any): LibraryRecipe {
  return {
    ...recipe,
    name: recipe?.name || 'מתכון ללא שם',
    category: recipe?.category || '',
  } as LibraryRecipe;
}

function parseViewParam(raw?: string | string[]): LibraryViewId {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value && VALID_VIEWS.has(value)) return value as LibraryViewId;
  return LIBRARY_VIEW.ALL as LibraryViewId;
}

interface LibraryRecipeCardCellProps {
  item: LibraryRecipe;
  isFavorite: boolean;
  isAddingMeal: boolean;
  isMarkingTested: boolean;
  canMarkTested: boolean;
  onPress: (recipe: RecipeDoc) => void;
  onToggleFavorite: (recipe: RecipeDoc) => void;
  onAddToMeal: (recipe: RecipeDoc) => void;
  onMarkTested: (recipeId: string) => void;
}

const LibraryRecipeCardCell = React.memo(function LibraryRecipeCardCell({
  item,
  isFavorite,
  isAddingMeal,
  isMarkingTested,
  canMarkTested,
  onPress,
  onToggleFavorite,
  onAddToMeal,
  onMarkTested,
}: LibraryRecipeCardCellProps) {
  return (
    <View style={styles.gridCell}>
      <RecipeCard
        recipe={item as RecipeDoc}
        isFavorite={isFavorite}
        showFavorite
        showAddToMeal
        addToMealBusy={isAddingMeal}
        statusBadge={<StatusBadge recipe={item} recipeId={item.id} />}
        onPress={onPress}
        onToggleFavorite={onToggleFavorite}
        onAddToMeal={onAddToMeal}
        footerSlot={
          canMarkTested ? (
            <PressableScale
              testID={`card-mark-tested-${item.id}`}
              disabled={isMarkingTested}
              hitSlop={{ top: 5, bottom: 5, left: 4, right: 4 }}
              onPress={(e) => {
                e.stopPropagation?.();
                onMarkTested(item.id);
              }}
              accessibilityRole="button"
              accessibilityLabel="סימון כנבדק"
              style={styles.markTestedBtn}
            >
              {isMarkingTested ? (
                <ActivityIndicator size="small" color={colors.primaryDark} />
              ) : (
                <>
                  <Ionicons name="checkmark" size={15} color={colors.primaryDark} />
                  <Text maxFontSizeMultiplier={1.2} style={styles.markTestedText}>
                    סימון כנבדק
                  </Text>
                </>
              )}
            </PressableScale>
          ) : undefined
        }
        style={styles.cardFill}
      />
    </View>
  );
});

export default function MyRecipesScreen() {
  const { user, isAuthenticated, isApproved, loading: sessionLoading } = useSession();
  const { showToast } = useToast();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ view?: string; category?: string; q?: string }>();

  const hasOwnRecipes = isApproved;
  const uid = user?.uid || '';

  const [activeView, setActiveView] = useState<LibraryViewId>(() =>
    hasOwnRecipes ? parseViewParam(params.view) : (LIBRARY_VIEW.SAVED as LibraryViewId),
  );
  const [selectedCategory, setSelectedCategory] = useState<string>(
    typeof params.category === 'string' && params.category ? params.category : 'all',
  );
  const [searchQuery, setSearchQuery] = useState<string>(
    typeof params.q === 'string' ? params.q : '',
  );
  const [filters, setFilters] = useState<RecipeFilters>({ ...EMPTY_FILTERS, tags: [] });
  const [filterSheetVisible, setFilterSheetVisible] = useState(false);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);

  const [views, setViews] = useState<Record<LibraryViewId, LibraryRecipe[]>>({
    all: [],
    mine: [],
    saved: [],
    shared: [],
    'to-try': [],
  });
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [addingMealId, setAddingMealId] = useState<string | null>(null);

  const loadSeqRef = useRef(0);
  const hasLoadedOnceRef = useRef(false);
  const favoriteIdsRef = useRef<string[]>([]);
  favoriteIdsRef.current = favoriteIds;
  const markingIdRef = useRef<string | null>(null);
  markingIdRef.current = markingId;
  const addingMealIdRef = useRef<string | null>(null);
  addingMealIdRef.current = addingMealId;

  const scopeScrollRef = useRef<ScrollView>(null);
  const scopeLayoutsRef = useRef<Record<string, { x: number; width: number }>>({});
  const scopeViewportWidthRef = useRef<number>(0);
  const scopeContentWidthRef = useRef<number>(0);

  // Reset initial-load tracker on account switch
  useEffect(() => {
    hasLoadedOnceRef.current = false;
  }, [uid]);

  // Redirect signed-out visitors back to home
  useEffect(() => {
    if (!sessionLoading && !isAuthenticated) {
      router.replace('/(tabs)/home');
    }
  }, [sessionLoading, isAuthenticated]);

  // Keep view aligned with role and route params
  useEffect(() => {
    if (!hasOwnRecipes) {
      setActiveView(LIBRARY_VIEW.SAVED as LibraryViewId);
      return;
    }
    if (params.view) {
      setActiveView(parseViewParam(params.view));
    }
  }, [hasOwnRecipes, params.view]);

  const loadLibrary = useCallback(
    async ({ silent = false }: { silent?: boolean } = {}) => {
      if (!uid) return;
      const seq = ++loadSeqRef.current;
      if (!silent) {
        setInitialLoading(true);
      }

      try {
        let fetchedFavIds: string[] = [];
        const [mineResult, savedResult, sharedResult] = await Promise.all([
          hasOwnRecipes
            ? (async () => {
                const [ownRecipes, submissionMap] = await Promise.all([
                  RecipeService.listMine(uid),
                  RecipeSubmissionService.listMineWithStatus(uid).catch(() => new Map()),
                ]);
                return (ownRecipes || []).map((recipe: any) => {
                  const sub = submissionMap.get(recipe.id);
                  return normalizeLibraryRecipe({
                    ...recipe,
                    submissionStatus: sub?.status,
                    rejectionReason: sub?.rejectionReason ?? null,
                    ownView: true,
                  });
                });
              })()
            : Promise.resolve<LibraryRecipe[]>([]),

          (async () => {
            const favIds = await FavoritesService.getFavoriteIds(uid).catch(() => []);
            fetchedFavIds = favIds || [];
            const fetched = await Promise.all(
              fetchedFavIds.map((id: string) => RecipeService.getById(id).catch(() => null)),
            );
            return fetched.filter(Boolean).map(normalizeLibraryRecipe);
          })(),

          hasOwnRecipes
            ? (async () => {
                try {
                  const shareRecords = await RecipeShareService.listSharedWithMe(uid);
                  const settled = await Promise.allSettled(
                    shareRecords.map(async (share) => {
                      const recipe = await RecipeService.getById(share.recipeId);
                      if (!recipe || recipe.authorId === uid) return null;
                      return normalizeLibraryRecipe({
                        ...recipe,
                        sharedBy: { uid: share.authorId, name: share.authorName },
                        sharedAt: share.sharedAt,
                      });
                    }),
                  );
                  return settled
                    .map((item) => (item.status === 'fulfilled' ? item.value : null))
                    .filter((item): item is LibraryRecipe => item !== null);
                } catch (err) {
                  captureError(err, { service: 'myRecipes', op: 'loadShared', uid });
                  return [];
                }
              })()
            : Promise.resolve<LibraryRecipe[]>([]),
        ]);

        if (seq !== loadSeqRef.current) return;

        setFavoriteIds(fetchedFavIds);
        const computed = computeLibraryViews(mineResult, savedResult, sharedResult);
        setViews(computed);
      } catch (err) {
        captureError(err, { service: 'myRecipes', op: 'loadLibrary', uid });
        showToast('לא הצלחנו לטעון את הספרייה. נסו שוב.', 'error');
      } finally {
        if (seq === loadSeqRef.current) {
          hasLoadedOnceRef.current = true;
          setInitialLoading(false);
          setRefreshing(false);
        }
      }
    },
    [uid, hasOwnRecipes, showToast],
  );

  // Refresh whenever screen regains focus (after edits, shares, deletes, or new recipes)
  useFocusEffect(
    useCallback(() => {
      if (!isAuthenticated || !uid) return;
      void loadLibrary({ silent: hasLoadedOnceRef.current });
    }, [isAuthenticated, uid, loadLibrary]),
  );

  // Live updates when favorites change elsewhere in the app
  useEffect(() => {
    if (!isAuthenticated || !uid) return;
    if (typeof FavoritesService?.subscribeFavoriteChanges !== 'function') return;
    const unsubscribe = FavoritesService.subscribeFavoriteChanges(
      ({ recipeId, isFavorite, userId }) => {
        if (userId !== uid) return;
        setFavoriteIds((prev) => {
          const next = new Set(prev);
          if (isFavorite) next.add(recipeId);
          else next.delete(recipeId);
          return Array.from(next);
        });
        void loadLibrary({ silent: true });
      },
    );
    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [isAuthenticated, uid, loadLibrary]);

  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    void loadLibrary({ silent: true });
  }, [loadLibrary]);

  const effectiveView: LibraryViewId = hasOwnRecipes
    ? activeView
    : (LIBRARY_VIEW.SAVED as LibraryViewId);
  const viewConfig = VIEW_CONFIGS[effectiveView];
  const recipesInView = views[effectiveView] || [];

  const scrollSelectedScopeIntoView = useCallback((viewId: LibraryViewId, animated = true) => {
    const layout = scopeLayoutsRef.current[viewId];
    const viewportW = scopeViewportWidthRef.current;
    const contentW = scopeContentWidthRef.current;
    if (!layout || viewportW <= 0 || contentW <= viewportW) return;
    const maxScroll = Math.max(0, contentW - viewportW);
    const targetX = Math.max(0, Math.min(maxScroll, layout.x - (viewportW - layout.width) / 2));
    scopeScrollRef.current?.scrollTo({ x: targetX, animated });
  }, []);

  useEffect(() => {
    if (!hasOwnRecipes) return;
    const timer = setTimeout(() => {
      scrollSelectedScopeIntoView(effectiveView, true);
    }, 60);
    return () => clearTimeout(timer);
  }, [hasOwnRecipes, effectiveView, scrollSelectedScopeIntoView]);

  const counts = useMemo(
    () => ({
      all: views.all.length,
      mine: views.mine.length,
      saved: views.saved.length,
      shared: views.shared.length,
      'to-try': views['to-try'].length,
    }),
    [views],
  );

  const availableCategories = useMemo(() => {
    const present = new Set<string>();
    for (const r of recipesInView) {
      if (r.category) present.add(r.category);
    }
    const ordered = CATEGORY_IDS.filter((cat) => present.has(cat));
    for (const cat of present) {
      if (!ordered.includes(cat)) ordered.push(cat);
    }
    return ordered;
  }, [recipesInView]);

  // Reset selectedCategory if switching views drops it
  useEffect(() => {
    if (selectedCategory !== 'all' && !availableCategories.includes(selectedCategory)) {
      setSelectedCategory('all');
    }
  }, [selectedCategory, availableCategories]);

  const baseInView = useMemo(() => {
    let list = recipesInView;
    if (selectedCategory !== 'all') {
      list = list.filter((r) => r.category === selectedCategory);
    }
    if (searchQuery.trim()) {
      list = FilterUtils.searchRecipes(list, searchQuery);
    }
    return list;
  }, [recipesInView, selectedCategory, searchQuery]);

  const filteredRecipes = useMemo(
    () => (FilterUtils as any).applyFilters(baseInView, filters, []) as LibraryRecipe[],
    [baseInView, filters],
  );

  const activeFilterCount = useMemo(() => countActiveFilters(filters), [filters]);

  const handleSelectView = useCallback((view: LibraryViewId) => {
    setActiveView(view);
    setSelectedCategory('all');
    setFilters({ ...EMPTY_FILTERS, tags: [] });
  }, []);

  const handleMarkTested = useCallback(
    (recipeId: string) => {
      if (!recipeId || markingIdRef.current) return;
      setMarkingId(recipeId);
      void RecipeService.markTested(recipeId)
        .then(async () => {
          showToast('סומן כנבדק', 'success');
          await loadLibrary({ silent: true });
        })
        .catch((err) => {
          captureError(err, { service: 'myRecipes', op: 'markTested', recipeId });
          showToast('לא הצלחנו לסמן את המתכון כנבדק. נסו שוב.', 'error');
        })
        .finally(() => {
          setMarkingId(null);
        });
    },
    [showToast, loadLibrary],
  );

  const handleAddToMeal = useCallback(
    (recipe: RecipeDoc) => {
      if (!uid || !recipe?.id || addingMealIdRef.current) return;
      setAddingMealId(recipe.id);
      void ActiveMealService.addToMeal(uid, recipe.id)
        .then((result: any) => {
          if (result?.reason === 'duplicate') {
            showToast('המתכון כבר נמצא בארוחה שלך', 'info');
          } else if (result?.success === false) {
            showToast('שגיאה בהוספת המתכון לארוחה', 'error');
          } else {
            showToast('המתכון נוסף לארוחה שלך', 'success');
          }
        })
        .catch((err) => {
          captureError(err, { service: 'myRecipes', op: 'addToMeal', recipeId: recipe.id });
          showToast('שגיאה בהוספת המתכון לארוחה', 'error');
        })
        .finally(() => {
          setAddingMealId(null);
        });
    },
    [uid, showToast],
  );

  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const handleToggleFavorite = useCallback(
    (recipe: RecipeDoc) => {
      if (!uid || !recipe?.id) return;
      void FavoritesService.toggleFavorite(uid, recipe.id, favoriteIdsRef.current).catch((err) => {
        captureError(err, { service: 'myRecipes', op: 'toggleFavorite', recipeId: recipe.id });
        showToast('לא ניתן לעדכן מועדפים כרגע. נסה שוב.', 'error');
      });
    },
    [uid, showToast],
  );

  const handlePressRecipe = useCallback((recipe: RecipeDoc) => {
    router.push(`/recipe/${recipe.id}`);
  }, []);

  const showMarkTested = hasOwnRecipes && effectiveView === LIBRARY_VIEW.TO_TRY;
  const emptyToBook = Boolean(viewConfig.toBook || !hasOwnRecipes);

  const renderRecipeCard = useCallback(
    ({ item }: { item: LibraryRecipe }) => (
      <LibraryRecipeCardCell
        item={item}
        isFavorite={favoriteSet.has(item.id)}
        isAddingMeal={addingMealId === item.id}
        isMarkingTested={markingId === item.id}
        canMarkTested={Boolean(showMarkTested && item.ownView && item.stage === 'to-try')}
        onPress={handlePressRecipe}
        onToggleFavorite={handleToggleFavorite}
        onAddToMeal={handleAddToMeal}
        onMarkTested={handleMarkTested}
      />
    ),
    [
      favoriteSet,
      addingMealId,
      markingId,
      showMarkTested,
      handlePressRecipe,
      handleToggleFavorite,
      handleAddToMeal,
      handleMarkTested,
    ],
  );

  if (!isAuthenticated) {
    return <View style={styles.screen} />;
  }

  const emptyComponent = initialLoading ? (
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
  ) : recipesInView.length === 0 ? (
    <EmptyState
      testID="library-empty-state"
      icon={emptyToBook ? 'book-outline' : 'bookmarks-outline'}
      title={viewConfig.emptyTitle}
      subtitle={viewConfig.emptyText}
      actionLabel={emptyToBook ? 'לספר המשפחתי' : 'מתכון חדש'}
      onAction={() => router.push(emptyToBook ? '/(tabs)/categories' : '/propose-recipe')}
    />
  ) : (
    <EmptyState
      icon="search-outline"
      title="לא נמצאו מתכונים"
      subtitle="נסו לשנות את מילות החיפוש או לבחור קטגוריה אחרת."
      actionLabel="ניקוי סינון"
      onAction={() => {
        setSearchQuery('');
        setSelectedCategory('all');
        setFilters({ ...EMPTY_FILTERS, tags: [] });
      }}
    />
  );

  const topPadding = hasOwnRecipes
    ? Math.max(insets.top, spacing.sm)
    : Math.max(insets.top, spacing.sm) + spacing.xs;

  return (
    <View testID="my-recipes-screen" style={[styles.screen, { paddingTop: topPadding }]}>
      {/* Scrollable Underline Scope Tabs (approved/manager) */}
      {hasOwnRecipes ? (
        <View style={styles.scopeTabsWrap}>
          <HorizontalFadeScroll
            ref={scopeScrollRef}
            contentContainerStyle={styles.scopeTabsRow}
            onLayout={(e) => {
              scopeViewportWidthRef.current = e.nativeEvent.layout.width;
              scrollSelectedScopeIntoView(effectiveView, false);
            }}
            onContentSizeChange={(w) => {
              scopeContentWidthRef.current = w;
              scrollSelectedScopeIntoView(effectiveView, false);
            }}
          >
            {SCOPE_ORDER.map((viewId) => {
              if (
                viewId === LIBRARY_VIEW.SHARED &&
                counts.shared === 0 &&
                effectiveView !== LIBRARY_VIEW.SHARED
              ) {
                return null;
              }
              const cfg = VIEW_CONFIGS[viewId];
              const selected = effectiveView === viewId;
              const count = counts[viewId];
              return (
                <View
                  key={viewId}
                  onLayout={(e) => {
                    scopeLayoutsRef.current[viewId] = {
                      x: e.nativeEvent.layout.x,
                      width: e.nativeEvent.layout.width,
                    };
                    if (effectiveView === viewId) {
                      scrollSelectedScopeIntoView(viewId, false);
                    }
                  }}
                >
                  <Pressable
                    testID={cfg.testID}
                    accessibilityRole="tab"
                    accessibilityState={{ selected }}
                    hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                    onPress={() => handleSelectView(viewId)}
                    style={({ pressed }) => [styles.scopeTab, pressed && styles.scopeTabPressed]}
                  >
                    <Text
                      maxFontSizeMultiplier={1.2}
                      style={[styles.scopeTabLabel, selected && styles.scopeTabLabelSelected]}
                    >
                      {cfg.label}
                    </Text>
                    <View style={[styles.tabCountBadge, selected && styles.tabCountBadgeSelected]}>
                      <Text
                        allowFontScaling={false}
                        style={[styles.tabCountText, selected && styles.tabCountTextSelected]}
                      >
                        {initialLoading ? '–' : String(count)}
                      </Text>
                    </View>
                    {selected ? <View style={styles.scopeTabIndicator} /> : null}
                  </Pressable>
                </View>
              );
            })}
          </HorizontalFadeScroll>
        </View>
      ) : null}

      {/* Pinned Search + Filter + Category Controls */}
      {initialLoading ? (
        <View style={styles.controlsWrap}>
          <View style={styles.searchSkeletonRow}>
            <View style={styles.searchSkeletonFlex}>
              <Skeleton height={44} radius={radii.pill} />
            </View>
            <Skeleton width={44} height={44} radius={radii.pill} />
          </View>
          <View style={styles.skeletonChipsRow}>
            <Skeleton width={88} height={30} radius={radii.pill} />
            <Skeleton width={68} height={30} radius={radii.pill} />
            <Skeleton width={76} height={30} radius={radii.pill} />
            <Skeleton width={64} height={30} radius={radii.pill} />
          </View>
        </View>
      ) : recipesInView.length > 0 ? (
        <View style={styles.controlsWrap}>
          <SearchFilterBar
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="חיפוש בספרייה..."
            activeFilterCount={activeFilterCount}
            onOpenFilters={() => setFilterSheetVisible(true)}
            searchTestID="library-search-input"
            filterTestID="library-filter-open-btn"
          />

          {availableCategories.length > 1 ? (
            <HorizontalFadeScroll contentContainerStyle={styles.categoryChipsScroll}>
              <Chip
                label="כל הקטגוריות"
                selected={selectedCategory === 'all'}
                onPress={() => setSelectedCategory('all')}
                style={styles.compactCategoryChip}
              />
              {availableCategories.map((catId) => (
                <Chip
                  key={catId}
                  label={getLocalizedCategoryName(catId)}
                  selected={selectedCategory === catId}
                  onPress={() => setSelectedCategory(catId)}
                  style={styles.compactCategoryChip}
                />
              ))}
            </HorizontalFadeScroll>
          ) : null}

          <ActiveFilterChipsBar
            filters={filters}
            onChangeFilters={setFilters}
            onClearAll={() => setFilters({ ...EMPTY_FILTERS, tags: [] })}
            contentContainerStyle={styles.activeFiltersScroll}
          />
        </View>
      ) : null}

      {/* Virtualized Recipe Grid */}
      <FlatList
        data={initialLoading ? [] : filteredRecipes}
        keyExtractor={(item) => item.id}
        numColumns={2}
        renderItem={renderRecipeCard}
        ListEmptyComponent={emptyComponent}
        columnWrapperStyle={styles.gridRow}
        contentContainerStyle={[styles.listContent, hasOwnRecipes && styles.listContentWithFab]}
        showsVerticalScrollIndicator={false}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      />

      {/* Thumb-Reachable Bottom FAB for Creating a New Recipe */}
      {hasOwnRecipes ? (
        <FloatingActionButton
          testID="library-new-recipe-btn"
          accessibilityLabel="מתכון חדש"
          onPress={() => router.push('/propose-recipe')}
        />
      ) : null}

      <FilterSheet
        visible={filterSheetVisible}
        recipes={baseInView as any}
        currentFilters={filters}
        favoriteIds={favoriteIds}
        isAuthenticated={isAuthenticated}
        showFavoritesToggle={false}
        onApply={(next) => setFilters(next)}
        onClear={() => setFilters({ ...EMPTY_FILTERS, tags: [] })}
        onClose={() => setFilterSheetVisible(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.surface0,
  },
  scopeTabsWrap: {
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  scopeTabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    gap: spacing.xs,
  },
  scopeTab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 11,
    minHeight: 44,
    position: 'relative',
  },
  scopeTabPressed: {
    opacity: 0.72,
  },
  scopeTabLabel: {
    fontSize: 14.5,
    ...fontStyles.bodyMedium,
    color: colors.ink3,
    includeFontPadding: false,
  },
  scopeTabLabelSelected: {
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
  },
  tabCountBadge: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabCountBadgeSelected: {
    backgroundColor: statusColors.approvedBg,
  },
  tabCountText: {
    fontSize: 11,
    ...fontStyles.bodyBold,
    color: colors.ink3,
    includeFontPadding: false,
  },
  tabCountTextSelected: {
    color: colors.primaryDark,
  },
  scopeTabIndicator: {
    position: 'absolute',
    bottom: 0,
    left: 6,
    right: 6,
    height: 2.5,
    borderRadius: 2,
    backgroundColor: colors.primary,
  },
  controlsWrap: {
    paddingTop: spacing.sm,
    gap: 8,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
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
  listContentWithFab: {
    paddingBottom: 92,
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
  markTestedBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    marginTop: spacing.xs,
    paddingVertical: 7,
    paddingHorizontal: 10,
    minHeight: 34,
    borderRadius: radii.sm,
    backgroundColor: statusColors.approvedBg,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  markTestedText: {
    fontSize: 12.5,
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
    includeFontPadding: false,
  },
  searchSkeletonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  searchSkeletonFlex: {
    flex: 1,
  },
  skeletonChipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.lg,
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
