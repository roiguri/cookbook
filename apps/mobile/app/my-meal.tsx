import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { formatRecipeData } from '@cookbook/core/recipe-utils/recipe-data-utils';
import { colors, fontFamilies, radii, shadows, spacing, statusColors, typeScale } from '@/theme';
import {
  Card,
  ConfirmDialog,
  EmptyState,
  ModalSheet,
  PressableScale,
  Skeleton,
  StackHeader,
  useToast,
} from '@/components/ui';
import {
  OfflineBanner,
  ShoppingListSheet,
  getRecipeIngredientKeys,
  useNetworkStatus,
  type MealRecipe,
} from '@/components/meal';
import {
  FullscreenMediaModal,
  RecipeContent,
  type FullscreenMediaItem,
} from '@/components/recipe-detail';
import { useSession } from '@/context/SessionContext';
import {
  ActiveMealService,
  type ActiveMealDoc,
  type RecipeMealState,
} from '@/services/meals/active-meal-service';
import { RecipeService } from '@/services/recipes/recipe-service';

const RECIPES_CACHE_PREFIX = 'cookbook:my_meal_recipes_cache:v2:';
const CHECKED_INGREDIENTS_PREFIX = 'cookbook:my_meal_checked_ingredients:v1:';

function toMealRecipe(raw: any, fallbackId: string): MealRecipe | null {
  const formatted = formatRecipeData(raw);
  if (!formatted) return null;
  return {
    id: formatted.id || fallbackId,
    name: formatted.name || '',
    category: formatted.category || '',
    prepTime: formatted.prepTime || 0,
    waitTime: formatted.waitTime || 0,
    difficulty: formatted.difficulty || '',
    description: formatted.description || '',
    attribution:
      formatted.attribution || (typeof raw?.attribution === 'string' ? raw.attribution : undefined),
    servings: formatted.servings > 0 ? formatted.servings : 1,
    servingsUnit: typeof raw?.servingsUnit === 'string' ? raw.servingsUnit : undefined,
    ingredients: formatted.ingredients,
    ingredientSections: formatted.ingredientSections,
    instructions: formatted.instructions,
    stages: formatted.stages,
    mediaInstructions: Array.isArray(formatted.mediaInstructions)
      ? formatted.mediaInstructions
      : Array.isArray(raw?.mediaInstructions)
        ? raw.mediaInstructions
        : undefined,
    comments: formatted.comments,
    images: Array.isArray(formatted.images)
      ? formatted.images
      : Array.isArray(raw?.images)
        ? raw.images
        : undefined,
    authorName: typeof raw?.authorName === 'string' ? raw.authorName : undefined,
    source: typeof raw?.source === 'string' ? raw.source : undefined,
  };
}

interface TabItem {
  id: string;
  name: string;
}

interface MealTabsBarProps {
  items: TabItem[];
  activeRecipeId: string | null;
  onSelectTab: (id: string) => void;
  onRequestRemove: (id: string) => void;
}

/**
 * Memoized horizontal RTL recipe pill tabs.
 * Only re-renders when recipeIds, resolved names, or activeRecipeId change —
 * never rebuilt on ingredient checkoffs, servings adjustments, or step progress.
 */
const MealTabsBar = React.memo(function MealTabsBar({
  items,
  activeRecipeId,
  onSelectTab,
  onRequestRemove,
}: MealTabsBarProps) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.tabsContent}
      style={styles.tabsScroll}
    >
      {items.map((item) => {
        const isActive = item.id === activeRecipeId;
        return (
          <View key={item.id} style={[styles.tabPill, isActive && styles.tabPillActive]}>
            <Pressable
              testID={`meal-tab-${item.id}`}
              onPress={() => onSelectTab(item.id)}
              accessibilityRole="tab"
              accessibilityState={{ selected: isActive }}
              hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
              style={styles.tabSelectArea}
            >
              <Text
                style={[styles.tabLabel, isActive && styles.tabLabelActive]}
                numberOfLines={1}
                maxFontSizeMultiplier={1.2}
              >
                {item.name}
              </Text>
            </Pressable>

            <PressableScale
              variant="icon"
              testID={`meal-tab-remove-${item.id}`}
              onPress={() => onRequestRemove(item.id)}
              accessibilityRole="button"
              accessibilityLabel={`הסר ${item.name} מהארוחה`}
              hitSlop={9}
              style={[styles.tabRemoveBtn, isActive && styles.tabRemoveBtnActive]}
            >
              <Ionicons
                name="close"
                size={15}
                color={isActive ? colors.buttonColor : colors.ink3}
              />
            </PressableScale>
          </View>
        );
      })}
    </ScrollView>
  );
});

export default function MyMealScreen() {
  const insets = useSafeAreaInsets();
  const { user, role, isAuthenticated, loading: sessionLoading } = useSession();
  const { showToast } = useToast();
  const { isOffline } = useNetworkStatus();

  const [meal, setMeal] = useState<ActiveMealDoc | null>(null);
  const [mealLoaded, setMealLoaded] = useState(false);
  const [recipes, setRecipes] = useState<Record<string, MealRecipe>>({});
  const [recipesHydrated, setRecipesHydrated] = useState(false);
  const [fetchingIds, setFetchingIds] = useState<Record<string, boolean>>({});
  const [shoppingSheetOpen, setShoppingSheetOpen] = useState(false);
  const [menuSheetOpen, setMenuSheetOpen] = useState(false);
  const [cookMode, setCookMode] = useState(false);
  const [checkedByRecipe, setCheckedByRecipe] = useState<Record<string, Record<number, boolean>>>(
    {},
  );
  const [fullscreenVisible, setFullscreenVisible] = useState(false);
  const [fullscreenItems, setFullscreenItems] = useState<FullscreenMediaItem[]>([]);
  const [fullscreenIndex, setFullscreenIndex] = useState(0);
  const [pendingRemoveId, setPendingRemoveId] = useState<string | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [mutatingConfirm, setMutatingConfirm] = useState(false);

  const recipesRef = useRef<Record<string, MealRecipe>>({});
  recipesRef.current = recipes;
  const inFlightRef = useRef<Set<string>>(new Set());

  const uid = user?.uid || null;

  // Auth guard
  useEffect(() => {
    if (!sessionLoading && !isAuthenticated) {
      router.replace('/(tabs)/home');
    }
  }, [sessionLoading, isAuthenticated]);

  // Hydrate persisted in-kitchen ingredient checkoffs per recipe
  useEffect(() => {
    if (!uid) {
      setCheckedByRecipe({});
      return;
    }

    let active = true;
    AsyncStorage.getItem(`${CHECKED_INGREDIENTS_PREFIX}${uid}`)
      .then((raw) => {
        if (!active || !raw) return;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          setCheckedByRecipe(parsed as Record<string, Record<number, boolean>>);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [uid]);

  // Hydrate locally cached meal recipes immediately for zero-network offline resilience
  useEffect(() => {
    if (!uid) {
      setRecipes({});
      setRecipesHydrated(false);
      return;
    }

    let active = true;
    setRecipesHydrated(false);
    AsyncStorage.getItem(`${RECIPES_CACHE_PREFIX}${uid}`)
      .then((raw) => {
        if (!active) return;
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            setRecipes(parsed as Record<string, MealRecipe>);
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setRecipesHydrated(true);
      });

    return () => {
      active = false;
    };
  }, [uid]);

  // Real-time ActiveMealService subscription (cache-first + offline queue + reconnect sync)
  useEffect(() => {
    if (!uid) {
      setMeal(null);
      setMealLoaded(true);
      return;
    }

    setMealLoaded(false);
    const unsub = ActiveMealService.subscribe(uid, (nextMeal) => {
      setMeal(nextMeal);
      setMealLoaded(true);
    });

    return () => {
      unsub();
    };
  }, [uid]);

  // Fetch any missing recipe docs (uses RecipeService offline AsyncStorage fallback + saves to my-meal cache)
  const recipeIdsKey = useMemo(() => (meal?.recipeIds || []).join(','), [meal?.recipeIds]);

  useEffect(() => {
    if (!uid || !recipesHydrated) return;
    const ids = recipeIdsKey ? recipeIdsKey.split(',').filter(Boolean) : [];
    const missing = ids.filter((id) => !recipesRef.current[id] && !inFlightRef.current.has(id));
    if (missing.length === 0) return;

    let cancelled = false;
    missing.forEach((id) => inFlightRef.current.add(id));
    setFetchingIds((prev) => {
      const next = { ...prev };
      missing.forEach((id) => {
        next[id] = true;
      });
      return next;
    });

    void Promise.all(
      missing.map(async (id) => {
        try {
          const raw = await RecipeService.getById(id);
          return { id, recipe: raw ? toMealRecipe(raw, id) : null };
        } catch {
          return { id, recipe: null };
        }
      }),
    ).then((results) => {
      missing.forEach((id) => inFlightRef.current.delete(id));
      if (cancelled) return;

      setFetchingIds((prev) => {
        const next = { ...prev };
        missing.forEach((id) => {
          delete next[id];
        });
        return next;
      });

      const loadedEntries = results.filter((r): r is { id: string; recipe: MealRecipe } =>
        Boolean(r.recipe),
      );
      if (loadedEntries.length === 0) return;

      setRecipes((prev) => {
        const merged = { ...prev };
        loadedEntries.forEach(({ id, recipe }) => {
          merged[id] = recipe;
        });
        void AsyncStorage.setItem(`${RECIPES_CACHE_PREFIX}${uid}`, JSON.stringify(merged)).catch(
          () => {},
        );
        return merged;
      });
    });

    return () => {
      cancelled = true;
    };
  }, [uid, recipeIdsKey, recipesHydrated, isOffline]);

  const recipeIds = useMemo(() => meal?.recipeIds || [], [meal?.recipeIds]);

  const activeRecipeId = useMemo(() => {
    if (!recipeIds.length) return null;
    if (meal?.activeRecipeId && recipeIds.includes(meal.activeRecipeId)) {
      return meal.activeRecipeId;
    }
    return recipeIds[0];
  }, [meal?.activeRecipeId, recipeIds]);

  useEffect(() => {
    setFullscreenVisible(false);
  }, [activeRecipeId]);

  const activeRecipe = activeRecipeId ? (recipes[activeRecipeId] ?? null) : null;
  const activeRecipeState: RecipeMealState | undefined = activeRecipeId
    ? meal?.recipeStates?.[activeRecipeId]
    : undefined;

  const baseServings =
    activeRecipe?.servings && activeRecipe.servings > 0 ? activeRecipe.servings : 1;
  const currentServings =
    activeRecipeState?.servings && activeRecipeState.servings > 0
      ? activeRecipeState.servings
      : baseServings;

  const currentStepIndex =
    typeof activeRecipeState?.currentStepIndex === 'number'
      ? activeRecipeState.currentStepIndex
      : -1;

  // Derived unselected ingredients set across all recipes in meal
  const unselectedSet = useMemo(() => {
    const set = new Set<string>();
    if (meal?.recipeStates) {
      Object.values(meal.recipeStates).forEach((state) => {
        if (Array.isArray(state?.unselectedIngredients)) {
          state.unselectedIngredients.forEach((key) => set.add(key));
        }
      });
    }
    return set;
  }, [meal?.recipeStates]);

  // Total selected shopping items count for the badge on shopping-list-open-btn
  const selectedShoppingCount = useMemo(() => {
    let count = 0;
    recipeIds.forEach((id) => {
      const rec = recipes[id];
      if (!rec) return;
      const keys = getRecipeIngredientKeys(rec, id);
      keys.forEach((key) => {
        if (!unselectedSet.has(key)) count += 1;
      });
    });
    return count;
  }, [recipeIds, recipes, unselectedSet]);

  // Stable tab items signature — decoupled from recipeStates / ingredient checkoffs!
  const tabSignature = useMemo(
    () => recipeIds.map((id) => `${id}:${recipes[id]?.name || ''}`).join('|'),
    [recipeIds, recipes],
  );

  const tabItems = useMemo<TabItem[]>(
    () =>
      recipeIds.map((id) => ({
        id,
        name: recipes[id]?.name || 'טוען...',
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tabSignature],
  );

  const handleSelectTab = useCallback(
    (id: string) => {
      if (!uid || id === activeRecipeId) return;
      void ActiveMealService.switchRecipe(uid, id);
    },
    [uid, activeRecipeId],
  );

  const handleRequestRemove = useCallback((id: string) => {
    setPendingRemoveId(id);
  }, []);

  const handleConfirmRemove = async () => {
    if (!uid || !pendingRemoveId) return;
    const removedId = pendingRemoveId;
    setMutatingConfirm(true);
    try {
      await ActiveMealService.removeFromMeal(uid, removedId);
      setPendingRemoveId(null);
      setCheckedByRecipe((prev) => {
        if (!(removedId in prev)) return prev;
        const next = { ...prev };
        delete next[removedId];
        void AsyncStorage.setItem(
          `${CHECKED_INGREDIENTS_PREFIX}${uid}`,
          JSON.stringify(next),
        ).catch(() => {});
        return next;
      });
      showToast('המתכון הוסר מהארוחה', 'info');
    } catch {
      showToast('הסרת המתכון נכשלה', 'error');
    } finally {
      setMutatingConfirm(false);
    }
  };

  const handleConfirmClear = async () => {
    if (!uid) return;
    setMutatingConfirm(true);
    try {
      await ActiveMealService.clearMeal(uid);
      setConfirmClearOpen(false);
      setMenuSheetOpen(false);
      setCookMode(false);
      setShoppingSheetOpen(false);
      setCheckedByRecipe({});
      void AsyncStorage.removeItem(`${CHECKED_INGREDIENTS_PREFIX}${uid}`).catch(() => {});
      showToast('הארוחה נוקתה', 'info');
    } catch {
      showToast('ניקוי הארוחה נכשל', 'error');
    } finally {
      setMutatingConfirm(false);
    }
  };

  const handleChangeServings = useCallback(
    (nextServings: number) => {
      if (!uid || !activeRecipeId) return;
      const clamped = Math.max(1, Math.min(999, Math.round(nextServings)));
      void ActiveMealService.updateRecipeState(uid, activeRecipeId, { servings: clamped });
    },
    [uid, activeRecipeId],
  );

  const handleSelectStep = useCallback(
    (stepIndex: number) => {
      if (!uid || !activeRecipeId) return;
      void ActiveMealService.updateRecipeState(uid, activeRecipeId, {
        currentStepIndex: stepIndex,
      });
    },
    [uid, activeRecipeId],
  );

  const handleToggleShoppingIngredient = useCallback(
    (recipeId: string, key: string) => {
      if (!uid) return;
      const currentForRecipe = meal?.recipeStates?.[recipeId]?.unselectedIngredients || [];
      const set = new Set(currentForRecipe);
      if (set.has(key)) {
        set.delete(key);
      } else {
        set.add(key);
      }
      void ActiveMealService.updateRecipeState(uid, recipeId, {
        unselectedIngredients: Array.from(set),
      });
    },
    [uid, meal?.recipeStates],
  );

  const handleBulkSelectRecipes = useCallback(
    (shouldSelect: boolean, targetRecipeIds: string[]) => {
      if (!uid) return;
      targetRecipeIds.forEach((recipeId) => {
        const recipe = recipesRef.current[recipeId];
        if (!recipe) return;
        const nextUnselected = shouldSelect ? [] : getRecipeIngredientKeys(recipe, recipeId);
        const prevUnselected = meal?.recipeStates?.[recipeId]?.unselectedIngredients || [];
        const changed =
          prevUnselected.length !== nextUnselected.length ||
          nextUnselected.some((k) => !prevUnselected.includes(k));
        if (changed) {
          void ActiveMealService.updateRecipeState(uid, recipeId, {
            unselectedIngredients: nextUnselected,
          });
        }
      });
    },
    [uid, meal?.recipeStates],
  );

  const toggleCookingIngredientCheck = useCallback(
    (globalIndex: number) => {
      if (!activeRecipeId) return;
      setCheckedByRecipe((prev) => {
        const nextForRecipe = {
          ...(prev[activeRecipeId] || {}),
          [globalIndex]: !prev[activeRecipeId]?.[globalIndex],
        };
        const next = { ...prev, [activeRecipeId]: nextForRecipe };
        if (uid) {
          void AsyncStorage.setItem(
            `${CHECKED_INGREDIENTS_PREFIX}${uid}`,
            JSON.stringify(next),
          ).catch(() => {});
        }
        return next;
      });
    },
    [activeRecipeId, uid],
  );

  const handleOpenFullscreen = useCallback((index: number, items: FullscreenMediaItem[]) => {
    if (items.length === 0) return;
    setFullscreenItems(items);
    setFullscreenIndex(index);
    setFullscreenVisible(true);
  }, []);

  if (!isAuthenticated) {
    return <View style={styles.screen} />;
  }

  const hasMeal = recipeIds.length > 0;

  return (
    <View testID="my-meal-screen" style={styles.screen}>
      <StackHeader
        title="הארוחה שלי"
        endAction={
          mealLoaded && hasMeal ? (
            <>
              <PressableScale
                testID="shopping-list-open-btn"
                onPress={() => setShoppingSheetOpen(true)}
                accessibilityRole="button"
                accessibilityLabel="רשימת מצרכים"
                hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                style={styles.shoppingBtn}
              >
                <Ionicons name="clipboard-outline" size={16} color={colors.buttonColor} />
                <Text style={styles.shoppingBtnLabel} maxFontSizeMultiplier={1.2}>
                  מצרכים
                </Text>
                {selectedShoppingCount > 0 ? (
                  <View style={styles.shoppingCountBadge}>
                    <Text style={styles.shoppingCountText} allowFontScaling={false}>
                      {selectedShoppingCount}
                    </Text>
                  </View>
                ) : null}
              </PressableScale>

              <PressableScale
                variant="icon"
                testID="meal-menu-btn"
                onPress={() => setMenuSheetOpen(true)}
                accessibilityRole="button"
                accessibilityLabel="אפשרויות ארוחה"
                style={styles.menuBtn}
              >
                <Ionicons name="ellipsis-vertical" size={19} color={colors.ink} />
              </PressableScale>
            </>
          ) : undefined
        }
      />
      <OfflineBanner isOffline={isOffline} />

      {!mealLoaded ? (
        <View style={styles.loadingWrap}>
          <Skeleton height={44} radius={radii.pill} />
          <Skeleton height={120} radius={radii.lg} />
          <Skeleton height={180} radius={radii.lg} />
        </View>
      ) : !hasMeal ? (
        <View style={styles.emptyWrap}>
          <EmptyState
            testID="meal-empty-state"
            icon="restaurant-outline"
            title="אין ארוחה פעילה"
            subtitle="התחל להוסיף מתכונים לארוחה שלך כדי לראות אותם כאן"
            actionLabel="חפש מתכונים"
            actionTestID="meal-empty-browse-btn"
            onAction={() => router.navigate('/(tabs)/categories')}
          />
        </View>
      ) : (
        <>
          {/* Compact RTL Recipe Tabs Header */}
          <View style={styles.mealHeader}>
            <MealTabsBar
              items={tabItems}
              activeRecipeId={activeRecipeId}
              onSelectTab={handleSelectTab}
              onRequestRemove={handleRequestRemove}
            />
          </View>

          {/* Active Recipe Kitchen Body (Shared Renderer) */}
          <ScrollView
            style={styles.bodyScroll}
            contentContainerStyle={[
              styles.bodyContent,
              { paddingBottom: Math.max(insets.bottom, spacing.xl) + spacing.md },
            ]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {activeRecipe ? (
              <RecipeContent
                recipe={activeRecipe}
                role={role}
                servings={currentServings}
                onChangeServings={handleChangeServings}
                checkedIngredients={activeRecipeId ? checkedByRecipe[activeRecipeId] || {} : {}}
                onToggleIngredient={toggleCookingIngredientCheck}
                activeStepIndex={currentStepIndex}
                onSelectStep={handleSelectStep}
                cookMode={cookMode}
                onToggleCookMode={() => setCookMode((v) => !v)}
                onOpenFullscreen={handleOpenFullscreen}
                servingsTestIDPrefix="meal-"
                cookModeToggleTestID="meal-cook-mode-toggle"
                titleEndAction={
                  <PressableScale
                    variant="icon"
                    onPress={() => router.push(`/recipe/${activeRecipe.id}`)}
                    accessibilityRole="button"
                    accessibilityLabel="פתח עמוד מתכון מלא"
                    style={styles.openDetailBtn}
                  >
                    <Ionicons name="open-outline" size={18} color={colors.primaryDark} />
                  </PressableScale>
                }
              />
            ) : activeRecipeId && fetchingIds[activeRecipeId] ? (
              <View style={styles.loadingWrap}>
                <Skeleton height={110} radius={radii.lg} />
                <Skeleton height={180} radius={radii.lg} />
              </View>
            ) : (
              <Card style={styles.offlineFallbackCard}>
                <Ionicons name="cloud-offline-outline" size={28} color={colors.caution} />
                <Text style={styles.offlineFallbackTitle}>המתכון לא שמור במכשיר</Text>
                <Text style={styles.offlineFallbackSub}>
                  {isOffline
                    ? 'המתכון ייטען אוטומטית כשתחזרו לרשת.'
                    : 'לא ניתן היה לטעון את פרטי המתכון כרגע.'}
                </Text>
              </Card>
            )}
          </ScrollView>
        </>
      )}

      {/* Shopping List Bottom Sheet */}
      <ShoppingListSheet
        visible={shoppingSheetOpen}
        onClose={() => setShoppingSheetOpen(false)}
        recipeIds={recipeIds}
        activeRecipeId={activeRecipeId}
        recipes={recipes}
        recipeStates={meal?.recipeStates || {}}
        unselectedSet={unselectedSet}
        onToggleIngredient={handleToggleShoppingIngredient}
        onBulkSelectRecipes={handleBulkSelectRecipes}
      />

      {/* Meal Options Bottom Sheet (Overflow Menu) */}
      <ModalSheet
        visible={menuSheetOpen}
        title="אפשרויות ארוחה"
        onClose={() => setMenuSheetOpen(false)}
        testID="meal-options-sheet"
        scrollable={false}
      >
        <View style={styles.optionsList}>
          {activeRecipe ? (
            <PressableScale
              onPress={() => {
                setMenuSheetOpen(false);
                router.push(`/recipe/${activeRecipe.id}`);
              }}
              accessibilityRole="button"
              accessibilityLabel="פתח עמוד מתכון מלא"
              style={styles.optionRow}
            >
              <View style={styles.optionIconBadge}>
                <Ionicons name="open-outline" size={19} color={colors.primaryDark} />
              </View>
              <Text style={styles.optionLabel}>פתח עמוד מתכון מלא</Text>
              <Ionicons name="chevron-back" size={17} color={colors.ink4} />
            </PressableScale>
          ) : null}

          <PressableScale
            testID="meal-clear-btn"
            onPress={() => {
              setMenuSheetOpen(false);
              setConfirmClearOpen(true);
            }}
            accessibilityRole="button"
            accessibilityLabel="נקה את כל הארוחה"
            style={[styles.optionRow, styles.optionRowDanger]}
          >
            <View style={[styles.optionIconBadge, styles.optionIconBadgeDanger]}>
              <Ionicons name="trash-outline" size={19} color={colors.secondary} />
            </View>
            <Text style={[styles.optionLabel, styles.optionLabelDanger]}>נקה את כל הארוחה</Text>
            <Ionicons name="chevron-back" size={17} color={colors.secondaryLight} />
          </PressableScale>
        </View>
      </ModalSheet>

      {/* Fullscreen Image & Step Video Viewer */}
      <FullscreenMediaModal
        visible={fullscreenVisible}
        items={fullscreenItems}
        initialIndex={fullscreenIndex}
        onClose={() => setFullscreenVisible(false)}
      />

      {/* Confirm Remove Single Recipe */}
      <ConfirmDialog
        visible={pendingRemoveId !== null}
        title="הסרת מתכון"
        message="האם להסיר את המתכון מהארוחה?"
        confirmLabel="הסר"
        cancelLabel="ביטול"
        destructive
        loading={mutatingConfirm}
        onConfirm={handleConfirmRemove}
        onCancel={() => setPendingRemoveId(null)}
        confirmTestID="meal-confirm-remove-btn"
        cancelTestID="meal-cancel-remove-btn"
      />

      {/* Confirm Clear Entire Meal */}
      <ConfirmDialog
        visible={confirmClearOpen}
        title="ניקוי הארוחה"
        message="האם לנקות את כל הארוחה? פעולה זו תסיר את כל המתכונים."
        confirmLabel="נקה הכל"
        cancelLabel="ביטול"
        destructive
        loading={mutatingConfirm}
        onConfirm={handleConfirmClear}
        onCancel={() => setConfirmClearOpen(false)}
        confirmTestID="meal-confirm-clear-btn"
        cancelTestID="meal-cancel-clear-btn"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.surface0,
  },
  loadingWrap: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  emptyWrap: {
    flex: 1,
    justifyContent: 'center',
  },
  shoppingBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.primary,
    borderRadius: radii.pill,
    paddingVertical: 7,
    paddingHorizontal: spacing.md,
    minHeight: 38,
    ...shadows.level1,
  },
  shoppingBtnLabel: {
    fontSize: typeScale.stepMinus1,
    fontFamily: fontFamilies.bodyBold,
    color: colors.buttonColor,
    includeFontPadding: false,
  },
  shoppingCountBadge: {
    backgroundColor: colors.primaryDark,
    borderRadius: radii.pill,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shoppingCountText: {
    fontSize: 11,
    fontFamily: fontFamilies.bodyBold,
    color: colors.buttonColor,
    includeFontPadding: false,
  },
  menuBtn: {
    width: 40,
    height: 40,
    borderRadius: radii.pill,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mealHeader: {
    backgroundColor: colors.surface1,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairlineStrong,
    paddingVertical: spacing.sm,
  },
  tabsScroll: {
    flexGrow: 0,
  },
  tabsContent: {
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
    alignItems: 'center',
  },
  tabPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface2,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    minHeight: 38,
    paddingStart: spacing.md,
    paddingEnd: 6,
    gap: 4,
    maxWidth: 230,
  },
  tabPillActive: {
    backgroundColor: colors.primaryDark,
    borderColor: colors.primaryDark,
  },
  tabSelectArea: {
    paddingVertical: 8,
    flexShrink: 1,
    justifyContent: 'center',
  },
  tabLabel: {
    fontSize: typeScale.stepMinus1,
    fontFamily: fontFamilies.bodyMedium,
    color: colors.ink2,
    includeFontPadding: false,
    textAlign: 'left',
  },
  tabLabelActive: {
    fontFamily: fontFamilies.bodyBold,
    color: colors.buttonColor,
  },
  tabRemoveBtn: {
    width: 26,
    height: 26,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface1,
  },
  tabRemoveBtnActive: {
    backgroundColor: colors.primary,
  },
  bodyScroll: {
    flex: 1,
  },
  bodyContent: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    gap: spacing.sm,
  },
  openDetailBtn: {
    width: 36,
    height: 36,
    borderRadius: radii.pill,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionsList: {
    gap: spacing.sm,
    paddingBottom: spacing.sm,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface1,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.hairline,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    minHeight: 54,
  },
  optionRowDanger: {
    backgroundColor: statusColors.rejectedBg,
    borderColor: colors.secondaryLight,
  },
  optionIconBadge: {
    width: 36,
    height: 36,
    borderRadius: radii.pill,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionIconBadgeDanger: {
    backgroundColor: colors.surface1,
  },
  optionLabel: {
    flex: 1,
    fontSize: typeScale.step0,
    fontFamily: fontFamilies.bodyMedium,
    color: colors.ink,
    textAlign: 'left',
    includeFontPadding: false,
  },
  optionLabelDanger: {
    fontFamily: fontFamilies.bodyBold,
    color: colors.secondaryDark,
  },
  offlineFallbackCard: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xl,
  },
  offlineFallbackTitle: {
    fontSize: typeScale.step1,
    fontFamily: fontFamilies.bodyBold,
    color: colors.ink,
    textAlign: 'center',
  },
  offlineFallbackSub: {
    fontSize: typeScale.step0,
    fontFamily: fontFamilies.body,
    color: colors.ink3,
    textAlign: 'center',
  },
});
