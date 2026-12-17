import React, { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { FilterUtils } from '@cookbook/core/filter-utils';
import { CATEGORY_IDS } from '@cookbook/core/recipe-model';
import {
  buildLibraryViews,
  filterLibraryBySource,
  LIBRARY_VIEW,
  mapLegacyLibraryView,
  sortLibraryRecipes,
} from '@cookbook/core/recipe-utils/library-views';
import { getLocalizedCategoryName } from '@cookbook/core/recipe-utils/recipe-data-utils';
import { colors, fontStyles, radii, shadows, spacing, statusColors } from '@/theme';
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
import { ImportInboxStrip, StatusBadge } from '@/components/library';
import { useSession } from '@/context/SessionContext';
import { useImportJobs } from '@/context/ImportJobsContext';
import { IMPORT_JOB_STATUS } from '@/services/recipes/import-jobs-service';
import { captureError } from '@/services/logger';
import { ActiveMealService } from '@/services/meals/active-meal-service';
import { RecipeService, type RecipeDoc } from '@/services/recipes/recipe-service';
import { RecipeShareService } from '@/services/recipes/recipe-share-service';
import { RecipeSubmissionService } from '@/services/recipes/recipe-submission-service';
import { FavoritesService } from '@/services/users/favorites-service';
import { ToTryService } from '@/services/users/to-try-service';

type LibraryTabId = 'all' | 'to-try';
type LibraryViewKey = 'all' | 'mine' | 'drafts' | 'saved' | 'shared' | 'to-try';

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

const computeLibraryViews = buildLibraryViews as unknown as (
  mine?: LibraryRecipe[],
  saved?: LibraryRecipe[],
  shared?: LibraryRecipe[],
  toTry?: LibraryRecipe[],
) => Record<LibraryViewKey, LibraryRecipe[]>;

function normalizeLibraryRecipe(recipe: any): LibraryRecipe {
  return {
    ...recipe,
    name: recipe?.name || 'מתכון ללא שם',
    category: recipe?.category || '',
  } as LibraryRecipe;
}

interface LibraryRecipeCardCellProps {
  item: LibraryRecipe;
  isFavorite: boolean;
  isAddingMeal: boolean;
  isMarkingTested: boolean;
  canMarkTested: boolean;
  isDraftMode: boolean;
  onPress: (recipe: RecipeDoc) => void;
  onEditDraft: (recipeId: string) => void;
  onToggleFavorite: (recipe: RecipeDoc) => void;
  onAddToMeal: (recipe: RecipeDoc) => void;
  onMarkTested: (recipe: LibraryRecipe) => void;
}

const keyExtractor = (item: LibraryRecipe) => item.id;

const LibraryRecipeCardCell = React.memo(function LibraryRecipeCardCell({
  item,
  isFavorite,
  isAddingMeal,
  isMarkingTested,
  canMarkTested,
  isDraftMode,
  onPress,
  onEditDraft,
  onToggleFavorite,
  onAddToMeal,
  onMarkTested,
}: LibraryRecipeCardCellProps) {
  const statusBadge = useMemo(
    () => <StatusBadge recipe={item} recipeId={item.id} hidePublished hideToTry={canMarkTested} />,
    [item, canMarkTested],
  );

  const footerSlot = useMemo(() => {
    if (isDraftMode) {
      return (
        <PressableScale
          testID={`card-edit-draft-${item.id}`}
          hitSlop={{ top: 5, bottom: 5, left: 4, right: 4 }}
          onPress={(e) => {
            e.stopPropagation?.();
            onEditDraft(item.id);
          }}
          accessibilityRole="button"
          accessibilityLabel="המשך עריכה"
          style={styles.editDraftBtn}
        >
          <Ionicons name="create-outline" size={14} color={statusColors.pendingText} />
          <Text maxFontSizeMultiplier={1.2} style={styles.editDraftText}>
            המשך עריכה
          </Text>
        </PressableScale>
      );
    }
    if (canMarkTested) {
      return (
        <PressableScale
          testID={`card-mark-tested-${item.id}`}
          disabled={isMarkingTested}
          hitSlop={{ top: 5, bottom: 5, left: 4, right: 4 }}
          onPress={(e) => {
            e.stopPropagation?.();
            onMarkTested(item);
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
      );
    }
    return undefined;
  }, [isDraftMode, canMarkTested, isMarkingTested, item, onEditDraft, onMarkTested]);

  return (
    <View style={styles.gridCell}>
      <RecipeCard
        recipe={item as RecipeDoc}
        isFavorite={isFavorite}
        showFavorite={!isDraftMode}
        showAddToMeal={!isDraftMode}
        addToMealBusy={isAddingMeal}
        statusBadge={statusBadge}
        onPress={onPress}
        onToggleFavorite={onToggleFavorite}
        onAddToMeal={onAddToMeal}
        footerSlot={footerSlot}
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

  const initialMapped = mapLegacyLibraryView(
    Array.isArray(params.view) ? params.view[0] : params.view,
  );
  const [selectedTab, setSelectedTab] = useState<LibraryTabId>(initialMapped.tab);
  const [activeTab, setActiveTab] = useState<LibraryTabId>(initialMapped.tab);
  const [onlyDrafts, setOnlyDrafts] = useState<boolean>(hasOwnRecipes && initialMapped.onlyDrafts);
  const [selectedCategory, setSelectedCategory] = useState<string>(
    typeof params.category === 'string' && params.category ? params.category : 'all',
  );
  const [searchQuery, setSearchQuery] = useState<string>(
    typeof params.q === 'string' ? params.q : '',
  );
  const [filters, setFilters] = useState<RecipeFilters>({
    ...EMPTY_FILTERS,
    tags: [],
    source: hasOwnRecipes ? initialMapped.source : 'all',
  });
  const [filterSheetVisible, setFilterSheetVisible] = useState(false);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [toTryIds, setToTryIds] = useState<string[]>([]);

  const [views, setViews] = useState<Record<LibraryViewKey, LibraryRecipe[]>>({
    all: [],
    mine: [],
    drafts: [],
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
  const isFocusedRef = useRef(false);
  const prevActiveImportIdsRef = useRef<Set<string>>(new Set());
  const { jobs: importJobs } = useImportJobs();
  const flatListRef = useRef<FlatList<LibraryRecipe>>(null);
  const scrollOffsetByTabRef = useRef<Record<LibraryTabId, number>>({ all: 0, 'to-try': 0 });
  const favoriteIdsRef = useRef<string[]>([]);
  favoriteIdsRef.current = favoriteIds;
  const toTryIdsRef = useRef<string[]>([]);
  toTryIdsRef.current = toTryIds;
  const markingIdRef = useRef<string | null>(null);
  markingIdRef.current = markingId;
  const addingMealIdRef = useRef<string | null>(null);
  addingMealIdRef.current = addingMealId;

  useEffect(() => {
    hasLoadedOnceRef.current = false;
  }, [uid]);

  useEffect(() => {
    if (!sessionLoading && !isAuthenticated) {
      router.replace('/(tabs)/home');
    }
  }, [sessionLoading, isAuthenticated]);

  // Honor legacy ?view= deep links cleanly
  useEffect(() => {
    const rawView = Array.isArray(params.view) ? params.view[0] : params.view;
    if (!rawView) return;
    const mapped = mapLegacyLibraryView(rawView);
    setSelectedTab(mapped.tab);
    setActiveTab(mapped.tab);
    setOnlyDrafts(hasOwnRecipes && mapped.onlyDrafts);
    if (hasOwnRecipes && mapped.source !== 'all') {
      setFilters((prev) => ({ ...prev, source: mapped.source }));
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
        let fetchedToTryIds: string[] = [];

        const [mineResult, favAndToTry, sharedResult] = await Promise.all([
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
            const [favIds, nextToTryIds] = await Promise.all([
              FavoritesService.getFavoriteIds(uid).catch(() => []),
              ToTryService.getToTryIds(uid).catch(() => []),
            ]);
            fetchedFavIds = favIds || [];
            fetchedToTryIds = nextToTryIds || [];
            const uniqueIds = Array.from(new Set([...fetchedFavIds, ...fetchedToTryIds]));
            const fetchedEntries = await Promise.all(
              uniqueIds.map(async (id) => {
                const doc = await RecipeService.getById(id).catch(() => null);
                return doc ? ([id, normalizeLibraryRecipe(doc)] as const) : null;
              }),
            );
            const byId = new Map<string, LibraryRecipe>();
            for (const entry of fetchedEntries) {
              if (entry) byId.set(entry[0], entry[1]);
            }
            return {
              saved: fetchedFavIds
                .map((id) => byId.get(id))
                .filter((r): r is LibraryRecipe => Boolean(r)),
              toTry: fetchedToTryIds
                .map((id) => byId.get(id))
                .filter((r): r is LibraryRecipe => Boolean(r)),
            };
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
        setToTryIds(fetchedToTryIds);
        const computed = computeLibraryViews(
          mineResult,
          favAndToTry.saved,
          sharedResult,
          favAndToTry.toTry,
        );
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

  useFocusEffect(
    useCallback(() => {
      isFocusedRef.current = true;
      if (isAuthenticated && uid) {
        void loadLibrary({ silent: hasLoadedOnceRef.current });
      }
      return () => {
        isFocusedRef.current = false;
      };
    }, [isAuthenticated, uid, loadLibrary]),
  );

  // Refresh drafts silently when returning from background (e.g. after sharing from Instagram)
  useEffect(() => {
    if (!isAuthenticated || !uid) return;
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && isFocusedRef.current) {
        void loadLibrary({ silent: true });
      }
    });
    return () => {
      sub.remove();
    };
  }, [isAuthenticated, uid, loadLibrary]);

  // Refresh drafts immediately when a background import finishes and lands as a private draft
  useEffect(() => {
    const currentActive = new Set(
      importJobs
        .filter(
          (j) => j.status === IMPORT_JOB_STATUS.QUEUED || j.status === IMPORT_JOB_STATUS.PROCESSING,
        )
        .map((j) => j.id),
    );
    const currentAll = new Set(importJobs.map((j) => j.id));
    let anyCompleted = false;
    for (const prevId of prevActiveImportIdsRef.current) {
      if (!currentAll.has(prevId)) {
        anyCompleted = true;
        break;
      }
    }
    prevActiveImportIdsRef.current = currentActive;

    if (anyCompleted && isAuthenticated && uid && hasLoadedOnceRef.current) {
      void loadLibrary({ silent: true });
    }
  }, [importJobs, isAuthenticated, uid, loadLibrary]);

  useEffect(() => {
    if (!isAuthenticated || !uid) return;
    const unsubFav =
      typeof FavoritesService?.subscribeFavoriteChanges === 'function'
        ? FavoritesService.subscribeFavoriteChanges(({ recipeId, isFavorite, userId }) => {
            if (userId !== uid) return;
            setFavoriteIds((prev) => {
              const next = new Set(prev);
              if (isFavorite) next.add(recipeId);
              else next.delete(recipeId);
              return Array.from(next);
            });
            void loadLibrary({ silent: true });
          })
        : null;
    const unsubToTry = ToTryService.subscribeToTryChanges(({ recipeId, isToTry, userId }) => {
      if (userId !== uid) return;
      setToTryIds((prev) => {
        const next = new Set(prev);
        if (isToTry) next.add(recipeId);
        else next.delete(recipeId);
        return Array.from(next);
      });
      void loadLibrary({ silent: true });
    });
    return () => {
      unsubFav?.();
      unsubToTry();
    };
  }, [isAuthenticated, uid, loadLibrary]);

  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    void loadLibrary({ silent: true });
  }, [loadLibrary]);

  const draftsList = views.drafts || [];
  // Exit drafts view automatically if all drafts were completed/deleted
  useEffect(() => {
    if (onlyDrafts && !initialLoading && draftsList.length === 0) {
      setOnlyDrafts(false);
    }
  }, [onlyDrafts, initialLoading, draftsList.length]);

  const recipesInView = onlyDrafts
    ? draftsList
    : activeTab === LIBRARY_VIEW.TO_TRY
      ? views['to-try'] || []
      : views.all || [];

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

  useEffect(() => {
    if (selectedCategory !== 'all' && !availableCategories.includes(selectedCategory)) {
      setSelectedCategory('all');
    }
  }, [selectedCategory, availableCategories]);

  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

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

  const filteredRecipes = useMemo(() => {
    const sourced =
      hasOwnRecipes && !onlyDrafts
        ? filterLibraryBySource(baseInView, filters.source || 'all', { savedIds: favoriteSet })
        : baseInView;
    const matched = (FilterUtils as any).applyFilters(
      sourced,
      filters,
      favoriteIds,
    ) as LibraryRecipe[];
    return sortLibraryRecipes(matched, filters.sort || 'newest');
  }, [onlyDrafts, hasOwnRecipes, baseInView, filters, favoriteSet, favoriteIds]);

  const activeFilterCount = useMemo(() => countActiveFilters(filters), [filters]);

  const handleSelectTab = useCallback((tab: LibraryTabId) => {
    setSelectedTab(tab);
    setOnlyDrafts(false);
    startTransition(() => {
      setActiveTab(tab);
      setSelectedCategory((prev) => (prev === 'all' ? prev : 'all'));
      setFilters((prev) =>
        countActiveFilters(prev) === 0 ? prev : { ...EMPTY_FILTERS, tags: [] },
      );
    });
    const targetOffset = scrollOffsetByTabRef.current[tab] || 0;
    requestAnimationFrame(() => {
      flatListRef.current?.scrollToOffset({ offset: targetOffset, animated: false });
    });
  }, []);

  const handleMarkTested = useCallback(
    (recipe: LibraryRecipe) => {
      if (!recipe?.id || markingIdRef.current) return;
      setMarkingId(recipe.id);
      const isOwnToTry = Boolean(recipe.ownView && recipe.stage === 'to-try');
      const isUserToTry = toTryIdsRef.current.includes(recipe.id);
      const ops: Promise<any>[] = [];
      if (isOwnToTry) ops.push(RecipeService.markTested(recipe.id));
      if (isUserToTry && uid) ops.push(ToTryService.removeFromToTry(uid, recipe.id));
      void Promise.all(ops)
        .then(async () => {
          showToast(isOwnToTry ? 'סומן כנבדק' : 'הוסר מרשימת ״לנסות״', 'success');
          await loadLibrary({ silent: true });
        })
        .catch((err) => {
          captureError(err, { service: 'myRecipes', op: 'markTested', recipeId: recipe.id });
          showToast('לא הצלחנו לעדכן את המתכון. נסו שוב.', 'error');
        })
        .finally(() => {
          setMarkingId(null);
        });
    },
    [uid, showToast, loadLibrary],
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

  const handleEditDraft = useCallback((recipeId: string) => {
    router.push({
      pathname: '/propose-recipe',
      params: { editId: recipeId, highlightMissing: '1' },
    });
  }, []);

  const showMarkTested = !onlyDrafts && activeTab === LIBRARY_VIEW.TO_TRY;

  const renderRecipeCard = useCallback(
    ({ item }: { item: LibraryRecipe }) => (
      <LibraryRecipeCardCell
        item={item}
        isFavorite={favoriteSet.has(item.id)}
        isAddingMeal={addingMealId === item.id}
        isMarkingTested={markingId === item.id}
        canMarkTested={showMarkTested}
        isDraftMode={onlyDrafts}
        onPress={handlePressRecipe}
        onEditDraft={handleEditDraft}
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
      onlyDrafts,
      handlePressRecipe,
      handleEditDraft,
      handleToggleFavorite,
      handleAddToMeal,
      handleMarkTested,
    ],
  );

  if (!isAuthenticated) {
    return <View style={styles.screen} />;
  }

  const allCount = views.all.length;
  const toTryCount = views['to-try'].length;
  const isToTryTab = activeTab === LIBRARY_VIEW.TO_TRY;

  const draftsStripNode =
    hasOwnRecipes && !initialLoading && draftsList.length > 0 && !isToTryTab ? (
      <Pressable
        testID={onlyDrafts ? 'library-drafts-exit-btn' : 'library-drafts-strip'}
        accessibilityRole="button"
        onPress={() => {
          setOnlyDrafts((prev) => !prev);
          requestAnimationFrame(() => {
            flatListRef.current?.scrollToOffset({ offset: 0, animated: false });
          });
        }}
        style={({ pressed }) => [styles.draftsStrip, pressed && styles.draftsStripPressed]}
      >
        <View style={styles.draftsStripLeft}>
          <View style={styles.draftsIconWrap}>
            <Ionicons name="create-outline" size={16} color={statusColors.pendingText} />
          </View>
          <View style={styles.draftsTextCol}>
            <Text style={styles.draftsTitle} numberOfLines={1}>
              {onlyDrafts
                ? `מציג טיוטות (${draftsList.length})`
                : draftsList.length === 1
                  ? 'טיוטה אחת בהכנה'
                  : `${draftsList.length} טיוטות בהכנה`}
            </Text>
            <Text style={styles.draftsSubtitle} numberOfLines={1}>
              {onlyDrafts
                ? 'לחצו על מתכון לתצוגה או להמשך עריכה'
                : draftsList.map((d) => d.name).join(', ')}
            </Text>
          </View>
        </View>
        <View style={styles.draftsPill}>
          <Text style={styles.draftsPillText}>
            {onlyDrafts ? 'חזרה להכל ✕' : `הצג (${draftsList.length})`}
          </Text>
        </View>
      </Pressable>
    ) : null;

  const listHeaderComponent = (
    <View style={styles.listHeader}>
      {hasOwnRecipes ? <ImportInboxStrip /> : null}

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
          </View>
        </View>
      ) : recipesInView.length > 0 ? (
        <View style={styles.controlsWrap}>
          <SearchFilterBar
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder={
              onlyDrafts
                ? 'חיפוש בטיוטות...'
                : isToTryTab
                  ? 'חיפוש ב״לנסות״...'
                  : 'חיפוש בספרייה...'
            }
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

      {draftsStripNode}
    </View>
  );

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
      icon={isToTryTab ? 'bookmark-outline' : hasOwnRecipes ? 'bookmarks-outline' : 'book-outline'}
      title={isToTryTab ? 'אין כרגע מתכונים לנסות' : 'הספרייה עדיין ריקה'}
      subtitle={
        isToTryTab
          ? 'הוסיפו מתכון חדש או סמנו מתכון מהספר המשפחתי דרך תפריט הפעולות כדי שיופיע כאן.'
          : hasOwnRecipes
            ? 'כתבו מתכון משלכם, או שמרו מתכון מהספר המשפחתי בלחיצה על הלב.'
            : 'לחצו על הלב בכרטיס של מתכון כדי לשמור אותו כאן.'
      }
      actionLabel={hasOwnRecipes && !isToTryTab ? 'מתכון חדש' : 'לספר המשפחתי'}
      onAction={() =>
        router.push(hasOwnRecipes && !isToTryTab ? '/propose-recipe' : '/(tabs)/categories')
      }
    />
  ) : (
    <EmptyState
      icon="search-outline"
      title="לא נמצאו מתכונים"
      subtitle="נסו לשנות את מילות החיפוש או לנקות את הסינון."
      actionLabel="ניקוי סינון"
      onAction={() => {
        setSearchQuery('');
        setSelectedCategory('all');
        setFilters({ ...EMPTY_FILTERS, tags: [] });
      }}
    />
  );

  const topPadding = Math.max(insets.top, spacing.sm) + spacing.xs;

  return (
    <View testID="my-recipes-screen" style={[styles.screen, { paddingTop: topPadding }]}>
      {/* Warm 2-Tab Pill Segmented Toggle (הכל | לנסות) */}
      <View style={styles.segToggleWrap}>
        <View style={styles.segToggleTrack}>
          <Pressable
            testID="library-chip-all"
            accessibilityRole="tab"
            accessibilityState={{ selected: selectedTab === 'all' }}
            onPress={() => handleSelectTab('all')}
            style={[
              styles.segTab,
              selectedTab === 'all' && styles.segTabActive,
              selectedTab === 'all' && shadows.level1,
            ]}
          >
            <Text
              maxFontSizeMultiplier={1.2}
              style={[styles.segTabLabel, selectedTab === 'all' && styles.segTabLabelActive]}
            >
              הכל
            </Text>
            <View
              style={[styles.tabCountBadge, selectedTab === 'all' && styles.tabCountBadgeSelected]}
            >
              <Text
                allowFontScaling={false}
                style={[styles.tabCountText, selectedTab === 'all' && styles.tabCountTextSelected]}
              >
                {initialLoading ? '-' : String(allCount)}
              </Text>
            </View>
          </Pressable>

          <Pressable
            testID="library-chip-to-try"
            accessibilityRole="tab"
            accessibilityState={{ selected: selectedTab === 'to-try' }}
            onPress={() => handleSelectTab('to-try')}
            style={[
              styles.segTab,
              selectedTab === 'to-try' && styles.segTabActive,
              selectedTab === 'to-try' && shadows.level1,
            ]}
          >
            <Text
              maxFontSizeMultiplier={1.2}
              style={[styles.segTabLabel, selectedTab === 'to-try' && styles.segTabLabelActive]}
            >
              לנסות
            </Text>
            <View
              style={[
                styles.tabCountBadge,
                selectedTab === 'to-try' && styles.tabCountBadgeSelected,
              ]}
            >
              <Text
                allowFontScaling={false}
                style={[
                  styles.tabCountText,
                  selectedTab === 'to-try' && styles.tabCountTextSelected,
                ]}
              >
                {initialLoading ? '-' : String(toTryCount)}
              </Text>
            </View>
          </Pressable>
        </View>
      </View>

      {/* Virtualized Recipe Grid with Scrollable Search, Categories & Drafts Strip */}
      <FlatList
        ref={flatListRef}
        data={initialLoading ? [] : filteredRecipes}
        keyExtractor={keyExtractor}
        numColumns={2}
        renderItem={renderRecipeCard}
        ListHeaderComponent={listHeaderComponent}
        ListEmptyComponent={emptyComponent}
        columnWrapperStyle={styles.gridRow}
        contentContainerStyle={[styles.listContent, hasOwnRecipes && styles.listContentWithFab]}
        showsVerticalScrollIndicator={false}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        onScroll={(e) => {
          if (!onlyDrafts) {
            scrollOffsetByTabRef.current[activeTab] = Math.max(0, e.nativeEvent.contentOffset.y);
          }
        }}
        initialNumToRender={6}
        maxToRenderPerBatch={6}
        windowSize={5}
        updateCellsBatchingPeriod={30}
        removeClippedSubviews
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      />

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
        showSourceFilter={hasOwnRecipes}
        showSortControl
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
  segToggleWrap: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  segToggleTrack: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: radii.pill,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  segTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 38,
    paddingVertical: 7,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
  },
  segTabActive: {
    backgroundColor: colors.surface1,
  },
  segTabLabel: {
    fontSize: 14,
    ...fontStyles.bodyMedium,
    color: colors.ink2,
    includeFontPadding: false,
  },
  segTabLabelActive: {
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
  },
  tabCountBadge: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.surface0,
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
  listHeader: {
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  controlsWrap: {
    gap: 8,
  },
  categoryChipsScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 2,
  },
  compactCategoryChip: {
    paddingVertical: 5,
    paddingHorizontal: 10,
  },
  activeFiltersScroll: {
    paddingHorizontal: 0,
  },
  draftsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingVertical: 10,
    paddingHorizontal: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: statusColors.pendingBg,
    borderWidth: 1,
    borderColor: colors.caution,
  },
  draftsStripPressed: {
    opacity: 0.86,
  },
  draftsStripLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minWidth: 0,
  },
  draftsIconWrap: {
    width: 32,
    height: 32,
    borderRadius: radii.md,
    backgroundColor: colors.surface1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  draftsTextCol: {
    flex: 1,
    gap: 2,
    minWidth: 0,
  },
  draftsTitle: {
    fontSize: 13,
    ...fontStyles.bodyBold,
    color: statusColors.pendingText,
    textAlign: 'left',
  },
  draftsSubtitle: {
    fontSize: 11.5,
    ...fontStyles.body,
    color: colors.ink2,
    textAlign: 'left',
  },
  draftsPill: {
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: radii.pill,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.caution,
  },
  draftsPillText: {
    fontSize: 11.5,
    ...fontStyles.bodyBold,
    color: statusColors.pendingText,
  },
  listContent: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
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
  editDraftBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    marginTop: spacing.xs,
    paddingVertical: 7,
    paddingHorizontal: 10,
    minHeight: 34,
    borderRadius: radii.sm,
    backgroundColor: statusColors.pendingBg,
    borderWidth: 1,
    borderColor: colors.caution,
  },
  editDraftText: {
    fontSize: 12.5,
    ...fontStyles.bodyBold,
    color: statusColors.pendingText,
    includeFontPadding: false,
  },
  searchSkeletonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  searchSkeletonFlex: {
    flex: 1,
  },
  skeletonChipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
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
