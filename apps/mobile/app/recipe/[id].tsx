import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { STAGE, VISIBILITY } from '@cookbook/core/recipe-model';
import {
  formatRecipeData,
  getRecipeCompleteness,
} from '@cookbook/core/recipe-utils/recipe-data-utils';
import {
  getRecipeStatus,
  RECIPE_STATUS,
  RECIPE_STATUS_LABELS,
} from '@cookbook/core/recipe-utils/recipe-status';
import { colors, fontStyles, radii, spacing, statusColors, typeScale } from '@/theme';
import { Button, Card, ConfirmDialog, PressableScale, Skeleton, useToast } from '@/components/ui';
import { RecipeStrip } from '@/components/browse';
import {
  ShareFamilyModal,
  SharedRecipeBanner,
  SubmissionActionsBar,
  getSharedFirstName,
} from '@/components/library';
import {
  FullscreenMediaModal,
  OwnerActionsSheet,
  RecipeContent,
  ShareMenuSheet,
  buildCanonicalRecipeUrl,
  getSuggestEditModalRenderer,
  shareRecipeAsText,
  subscribeSuggestEditModalRenderer,
  type FullscreenMediaItem,
  type ShareMode,
  type SuggestEditModalRenderer,
} from '@/components/recipe-detail';
import { useNavBadges } from '@/context/NavBadgesContext';
import { useSession } from '@/context/SessionContext';
import { captureError } from '@/services/logger';
import { ActiveMealService } from '@/services/meals/active-meal-service';
import { RecipeService, type RecipeDoc } from '@/services/recipes/recipe-service';
import {
  RecipeShareService,
  type RecipeShareRecord,
} from '@/services/recipes/recipe-share-service';
import {
  RecipeSubmissionService,
  type RecipeSubmission,
} from '@/services/recipes/recipe-submission-service';
import { FavoritesService } from '@/services/users/favorites-service';
import { ToTryService } from '@/services/users/to-try-service';

function normalizeLoadedRecipe(raw: RecipeDoc, fallbackId: string): RecipeDoc | null {
  const formatted = formatRecipeData(raw);
  if (!formatted) return null;
  return {
    ...formatted,
    id: formatted.id || raw.id || fallbackId,
    servingsUnit: typeof raw.servingsUnit === 'string' ? raw.servingsUnit : undefined,
    authorName: typeof raw.authorName === 'string' ? raw.authorName : undefined,
    source: typeof raw.source === 'string' ? raw.source : undefined,
    stepTimers: (raw as { stepTimers?: unknown }).stepTimers ?? formatted.stepTimers,
  };
}

export default function RecipeDetailScreen() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const recipeId = Array.isArray(params.id) ? params.id[0] || '' : params.id || '';

  const insets = useSafeAreaInsets();
  const {
    user,
    profile,
    role,
    isAuthenticated,
    isApproved,
    loading: sessionLoading,
  } = useSession();
  const { showToast } = useToast();
  const { activeMealRecipeIds } = useNavBadges();

  const [recipe, setRecipe] = useState<RecipeDoc | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [notFound, setNotFound] = useState(false);

  const [submission, setSubmission] = useState<RecipeSubmission | null | undefined>(undefined);
  const [sharedBy, setSharedBy] = useState<RecipeShareRecord | null>(null);
  const [relatedRecipes, setRelatedRecipes] = useState<RecipeDoc[]>([]);

  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [toTryIds, setToTryIds] = useState<string[]>([]);
  const [servings, setServings] = useState(1);
  const [checkedIngredients, setCheckedIngredients] = useState<Record<number, boolean>>({});
  const [activeStepIndex, setActiveStepIndex] = useState<number>(-1);
  const [cookMode, setCookMode] = useState(false);

  const [fullscreenVisible, setFullscreenVisible] = useState(false);
  const [fullscreenItems, setFullscreenItems] = useState<FullscreenMediaItem[]>([]);
  const [fullscreenIndex, setFullscreenIndex] = useState(0);

  const [shareSheetOpen, setShareSheetOpen] = useState(false);
  const [shareFamilyOpen, setShareFamilyOpen] = useState(false);
  const [actionsSheetOpen, setActionsSheetOpen] = useState(false);
  const [suggestEditOpen, setSuggestEditOpen] = useState(false);
  const [suggestEditRenderer, setSuggestEditRenderer] = useState<SuggestEditModalRenderer | null>(
    () => getSuggestEditModalRenderer(),
  );

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [publishBlockedOpen, setPublishBlockedOpen] = useState(false);
  const [confirmCancelSubOpen, setConfirmCancelSubOpen] = useState(false);
  const [confirmResubmitOpen, setConfirmResubmitOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [confirmLeaveShareOpen, setConfirmLeaveShareOpen] = useState(false);
  const [guestPromptReason, setGuestPromptReason] = useState<'favorite' | 'meal' | null>(null);

  const loadSeqRef = useRef(0);
  const prevAuthUidRef = useRef<string | null>(user?.uid || null);
  const hadLoadedOnceRef = useRef(false);
  const scrollY = useRef(new Animated.Value(0)).current;
  const [titleFadeThreshold, setTitleFadeThreshold] = useState(64);

  const handleTitleLayout = useCallback((bottomY: number) => {
    if (bottomY > 24) {
      setTitleFadeThreshold(Math.round(bottomY));
    }
  }, []);

  const topBarTitleOpacity = useMemo(
    () =>
      scrollY.interpolate({
        inputRange: [Math.max(12, titleFadeThreshold - 16), titleFadeThreshold + 20],
        outputRange: [0, 1],
        extrapolate: 'clamp',
      }),
    [scrollY, titleFadeThreshold],
  );

  const topBarTitleTranslateY = useMemo(
    () =>
      scrollY.interpolate({
        inputRange: [Math.max(12, titleFadeThreshold - 16), titleFadeThreshold + 20],
        outputRange: [6, 0],
        extrapolate: 'clamp',
      }),
    [scrollY, titleFadeThreshold],
  );

  const handleScroll = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
        useNativeDriver: true,
      }),
    [scrollY],
  );

  const uid = user?.uid || null;
  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  // Subscribe to Slice 06 SuggestEditModal renderer registration
  useEffect(() => {
    setSuggestEditRenderer(() => getSuggestEditModalRenderer());
    return subscribeSuggestEditModalRenderer(() => {
      setSuggestEditRenderer(() => getSuggestEditModalRenderer());
    });
  }, []);

  // Reset per-recipe UI state whenever route ID changes
  useEffect(() => {
    setRecipe(null);
    setNotFound(false);
    setLoading(true);
    setSubmission(undefined);
    setSharedBy(null);
    setRelatedRecipes([]);
    setCheckedIngredients({});
    setActiveStepIndex(-1);
    setCookMode(false);
    setShareSheetOpen(false);
    setShareFamilyOpen(false);
    setActionsSheetOpen(false);
    setSuggestEditOpen(false);
    setGuestPromptReason(null);
    hadLoadedOnceRef.current = false;
    scrollY.setValue(0);
    setTitleFadeThreshold(64);
  }, [recipeId, scrollY]);

  const loadFavorites = useCallback(async () => {
    if (!uid) {
      setFavoriteIds([]);
      return;
    }
    try {
      const [ids, nextToTry] = await Promise.all([
        FavoritesService.getFavoriteIds(uid),
        ToTryService.getToTryIds(uid),
      ]);
      setFavoriteIds(ids);
      setToTryIds(nextToTry);
    } catch {
      // Non-blocking
    }
  }, [uid]);

  useEffect(() => {
    void loadFavorites();
  }, [loadFavorites]);

  useEffect(() => {
    return ToTryService.subscribeToTryChanges(({ recipeId: changedId, isToTry, userId }) => {
      if (!uid || userId !== uid) return;
      setToTryIds((prev) => {
        const next = new Set(prev);
        if (isToTry) next.add(changedId);
        else next.delete(changedId);
        return Array.from(next);
      });
    });
  }, [uid]);

  useEffect(() => {
    return FavoritesService.subscribeFavoriteChanges(
      ({ recipeId: changedId, isFavorite, userId }) => {
        if (!uid || userId !== uid) return;
        setFavoriteIds((prev) => {
          const next = new Set(prev);
          if (isFavorite) next.add(changedId);
          else next.delete(changedId);
          return Array.from(next);
        });
      },
    );
  }, [uid]);

  const loadRecipe = useCallback(
    async ({ silent = false }: { silent?: boolean } = {}) => {
      if (!recipeId) {
        setRecipe(null);
        setNotFound(true);
        setLoading(false);
        return;
      }

      const seq = ++loadSeqRef.current;
      if (!silent) {
        setLoading(true);
      }

      try {
        const raw = await RecipeService.get(recipeId);
        if (seq !== loadSeqRef.current) return;

        if (!raw) {
          setRecipe(null);
          setNotFound(true);
          setLoading(false);
          setRefreshing(false);
          return;
        }

        const normalized = normalizeLoadedRecipe(raw, recipeId);
        if (!normalized) {
          setRecipe(null);
          setNotFound(true);
          setLoading(false);
          setRefreshing(false);
          return;
        }

        setRecipe(normalized);
        setNotFound(false);

        const base = normalized.servings && normalized.servings > 0 ? normalized.servings : 1;
        if (!hadLoadedOnceRef.current) {
          setServings(base);
          hadLoadedOnceRef.current = true;
        }

        setLoading(false);
        setRefreshing(false);

        // Load related published recipes asynchronously (strictly visibility === 'published')
        const relIds = Array.isArray(normalized.relatedRecipes)
          ? Array.from(
              new Set(
                normalized.relatedRecipes.filter(
                  (rid): rid is string =>
                    typeof rid === 'string' && rid.trim().length > 0 && rid !== normalized.id,
                ),
              ),
            )
          : [];

        if (relIds.length > 0) {
          void Promise.all(relIds.map((rid) => RecipeService.get(rid).catch(() => null))).then(
            (docs) => {
              if (seq !== loadSeqRef.current) return;
              const publishedOnly = docs.filter((doc): doc is RecipeDoc =>
                Boolean(doc && doc.visibility === VISIBILITY.PUBLISHED),
              );
              setRelatedRecipes(publishedOnly);
            },
          );
        } else {
          setRelatedRecipes([]);
        }
      } catch (err: any) {
        if (seq !== loadSeqRef.current) return;
        const code = String(err?.code || '');
        if (code !== 'permission-denied' && code !== 'firestore/permission-denied') {
          captureError(err, { service: 'recipeDetail', op: 'loadRecipe', recipeId });
        }
        setRecipe(null);
        setNotFound(true);
        setLoading(false);
        setRefreshing(false);
      }
    },
    [recipeId],
  );

  // Initial load & refresh on screen focus (e.g. returning from edit or auth)
  useFocusEffect(
    useCallback(() => {
      void loadRecipe({ silent: hadLoadedOnceRef.current });
      if (uid) {
        void loadFavorites();
      }
    }, [loadRecipe, loadFavorites, uid]),
  );

  // React to auth transitions:
  // 1. Signing out while viewing a private recipe redirects cleanly to /(tabs)/home.
  // 2. Signing in while on a not-found private recipe retries loading automatically.
  useEffect(() => {
    const prevUid = prevAuthUidRef.current;
    prevAuthUidRef.current = uid;

    if (!sessionLoading && !uid && recipe && recipe.visibility !== VISIBILITY.PUBLISHED) {
      setRecipe(null);
      router.replace('/(tabs)/home');
      return;
    }

    if (prevUid !== uid && uid && notFound) {
      void loadRecipe({ silent: false });
    }
  }, [uid, sessionLoading, recipe, notFound, loadRecipe]);

  const isPublished = recipe?.visibility === VISIBILITY.PUBLISHED;
  const isPrivate = Boolean(recipe && !isPublished);
  const isOwner = Boolean(recipe && uid && recipe.authorId === uid && isApproved);

  // Load owner's submission record
  const refreshSubmission = useCallback(async () => {
    if (!recipe?.id || !isOwner) {
      setSubmission(undefined);
      return;
    }
    try {
      const sub = await RecipeSubmissionService.getByRecipeId(recipe.id);
      setSubmission(sub || null);
    } catch {
      setSubmission(null);
    }
  }, [recipe?.id, isOwner]);

  useEffect(() => {
    void refreshSubmission();
  }, [refreshSubmission]);

  // Load shared-by metadata when viewing someone else's private recipe
  useEffect(() => {
    if (!recipe?.id || !uid || isPublished || recipe.authorId === uid) {
      setSharedBy(null);
      return;
    }
    let active = true;
    RecipeShareService.getMine(recipe.id, uid)
      .then((share) => {
        if (active) setSharedBy(share);
      })
      .catch(() => {
        if (active) setSharedBy(null);
      });
    return () => {
      active = false;
    };
  }, [recipe?.id, recipe?.authorId, isPublished, uid]);

  // Share mode matches Web `recipe-detail-page.js`:
  // published -> link or text; author's private (approved) -> family or text; shared/other private -> text only
  const shareMode: ShareMode = useMemo(() => {
    if (!recipe) return 'text';
    if (recipe.visibility === VISIBILITY.PUBLISHED) return 'published';
    return isOwner ? 'family' : 'text';
  }, [recipe, isOwner]);

  const headerStatus = useMemo(() => {
    if (!recipe) return null;
    if (sharedBy && !isOwner && isPrivate) return 'shared';
    if (!isOwner) return null;
    const status = getRecipeStatus({
      ...recipe,
      submissionStatus: submission?.status,
      ownView: true,
    });
    // Hide redundant "published" status on Recipe Detail eyebrow
    if (status === RECIPE_STATUS.PUBLISHED) return null;
    return status;
  }, [recipe, sharedBy, isOwner, isPrivate, submission?.status]);

  const headerStatusMeta = useMemo(() => {
    if (!headerStatus) return null;
    if (headerStatus === 'shared') {
      const firstName = getSharedFirstName(sharedBy?.authorName);
      return {
        label: firstName ? `מ־${firstName}` : 'שותף איתך',
        dotColor: colors.primary,
        textColor: colors.primaryDark,
      };
    }
    const label = RECIPE_STATUS_LABELS[headerStatus] || headerStatus;
    switch (headerStatus) {
      case RECIPE_STATUS.PENDING:
        return { label, dotColor: colors.caution, textColor: statusColors.pendingText };
      case RECIPE_STATUS.REJECTED:
        return { label, dotColor: colors.secondary, textColor: colors.secondary };
      case RECIPE_STATUS.TO_TRY:
        return { label, dotColor: colors.caution, textColor: colors.ink2 };
      case RECIPE_STATUS.PRIVATE:
      default:
        return { label, dotColor: colors.ink3, textColor: colors.ink3 };
    }
  }, [headerStatus, sharedBy?.authorName]);

  const handleBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/home');
    }
  }, []);

  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    void loadRecipe({ silent: true });
    void refreshSubmission();
    if (uid) void loadFavorites();
  }, [loadRecipe, refreshSubmission, loadFavorites, uid]);

  const handleToggleIngredient = useCallback((globalIndex: number) => {
    setCheckedIngredients((prev) => ({
      ...prev,
      [globalIndex]: !prev[globalIndex],
    }));
  }, []);

  const handleToggleCookMode = useCallback(() => {
    setCookMode((prev) => !prev);
  }, []);

  const handleOpenFullscreen = useCallback((index: number, items: FullscreenMediaItem[]) => {
    if (items.length === 0) return;
    setFullscreenItems(items);
    setFullscreenIndex(index);
    setFullscreenVisible(true);
  }, []);

  const handleToggleFavorite = useCallback(
    async (targetId?: string) => {
      if (!isAuthenticated || !uid) {
        setGuestPromptReason('favorite');
        return;
      }
      const idToToggle = targetId || recipe?.id;
      if (!idToToggle) return;
      try {
        await FavoritesService.toggleFavorite(uid, idToToggle, favoriteIds);
      } catch {
        showToast('לא ניתן לעדכן מועדפים כרגע. נסה שוב.', 'error');
      }
    },
    [isAuthenticated, uid, recipe?.id, favoriteIds, showToast],
  );

  const handleAddToMeal = useCallback(
    async (targetId?: string, targetServings?: number) => {
      if (!isAuthenticated || !uid) {
        setGuestPromptReason('meal');
        return;
      }
      const idToAdd = targetId || recipe?.id;
      if (!idToAdd) return;
      setBusyAction('meal');
      try {
        const res = await ActiveMealService.addToMeal(uid, idToAdd, targetServings ?? servings);
        if (res.success) {
          showToast('המתכון נוסף לארוחה שלך בהצלחה', 'success');
        } else if (res.reason === 'duplicate') {
          showToast('המתכון כבר נמצא בארוחה שלך', 'info');
        } else {
          showToast('שגיאה בהוספת המתכון לארוחה', 'error');
        }
      } catch {
        showToast('שגיאה בהוספת המתכון לארוחה', 'error');
      } finally {
        setBusyAction(null);
      }
    },
    [isAuthenticated, uid, recipe?.id, servings, showToast],
  );

  const handleSharePress = useCallback(() => {
    if (!recipe) return;
    if (shareMode === 'text') {
      void shareRecipeAsText(recipe, servings, showToast);
      return;
    }
    setShareSheetOpen(true);
  }, [recipe, shareMode, servings, showToast]);

  const handleMarkTested = useCallback(async () => {
    if (!recipe?.id) return;
    setActionsSheetOpen(false);
    setBusyAction('stage');
    try {
      await RecipeService.markTested(recipe.id);
      showToast('סומן כנבדק — המתכון עבר לספרייה שלכם', 'success');
      await loadRecipe({ silent: true });
    } catch (err) {
      captureError(err, { service: 'recipeDetail', op: 'markTested', recipeId: recipe.id });
      showToast('לא הצלחנו לסמן את המתכון כנבדק. נסו שוב.', 'error');
    } finally {
      setBusyAction(null);
    }
  }, [recipe?.id, showToast, loadRecipe]);

  const handleMarkToTry = useCallback(async () => {
    if (!recipe?.id) return;
    setActionsSheetOpen(false);
    setBusyAction('stage');
    try {
      await RecipeService.markToTry(recipe.id);
      showToast('הוחזר ל״לנסות״', 'success');
      await loadRecipe({ silent: true });
    } catch (err) {
      captureError(err, { service: 'recipeDetail', op: 'markToTry', recipeId: recipe.id });
      showToast('לא הצלחנו להחזיר את המתכון ל״לנסות״. נסו שוב.', 'error');
    } finally {
      setBusyAction(null);
    }
  }, [recipe?.id, showToast, loadRecipe]);

  const handleToggleUserToTry = useCallback(async () => {
    if (!uid || !recipe?.id) return;
    setActionsSheetOpen(false);
    setBusyAction('toTry');
    try {
      const added = await ToTryService.toggleToTry(uid, recipe.id, toTryIds);
      showToast(added ? 'נוסף לרשימת ״לנסות״' : 'הוסר מרשימת ״לנסות״', 'success');
    } catch {
      showToast('לא ניתן לעדכן את ״לנסות״ כרגע. נסו שוב.', 'error');
    } finally {
      setBusyAction(null);
    }
  }, [uid, recipe?.id, toTryIds, showToast]);

  const handleOpenEdit = useCallback(
    (withResubmit = false) => {
      if (!recipe?.id) return;
      setActionsSheetOpen(false);
      setConfirmResubmitOpen(false);
      router.push({
        pathname: '/propose-recipe',
        params: withResubmit ? { editId: recipe.id, resubmit: 'true' } : { editId: recipe.id },
      });
    },
    [recipe?.id],
  );

  const handleDirectResubmit = useCallback(async () => {
    if (!recipe?.id) return;
    setBusyAction('resubmit');
    try {
      await RecipeSubmissionService.resubmit(recipe.id);
      setConfirmResubmitOpen(false);
      setActionsSheetOpen(false);
      showToast('המתכון נשלח שוב לאישור', 'success');
      await refreshSubmission();
    } catch (err) {
      captureError(err, { service: 'recipeDetail', op: 'resubmit', recipeId: recipe.id });
      showToast('השליחה מחדש נכשלה. נסו שוב.', 'error');
    } finally {
      setBusyAction(null);
    }
  }, [recipe?.id, showToast, refreshSubmission]);

  const handleConfirmSubmitForApproval = useCallback(async () => {
    if (!recipe?.id || !uid) return;
    setBusyAction('submit');
    try {
      await RecipeSubmissionService.submit({
        recipeId: recipe.id,
        authorId: uid,
        recipeName: recipe.name,
        authorName: profile?.fullName || user?.displayName || undefined,
        category: recipe.category,
      });
      setConfirmSubmitOpen(false);
      setActionsSheetOpen(false);
      showToast('המתכון נשלח לאישור', 'success');
      await refreshSubmission();
    } catch (err) {
      captureError(err, { service: 'recipeDetail', op: 'submit', recipeId: recipe.id });
      showToast('לא הצלחנו לשלוח את המתכון. נסו שוב.', 'error');
    } finally {
      setBusyAction(null);
    }
  }, [recipe, uid, profile?.fullName, user?.displayName, showToast, refreshSubmission]);

  const handleConfirmCancelSubmission = useCallback(async () => {
    if (!recipe?.id) return;
    setBusyAction('cancel-submit');
    try {
      if (isApproved) {
        await RecipeSubmissionService.cancel(recipe.id);
        setConfirmCancelSubOpen(false);
        setActionsSheetOpen(false);
        showToast('השליחה בוטלה', 'success');
        await refreshSubmission();
      } else {
        await RecipeSubmissionService.deleteRecipe(recipe.id, {
          authorId: recipe.authorId || uid || undefined,
          images: recipe.images,
        });
        setConfirmCancelSubOpen(false);
        setActionsSheetOpen(false);
        showToast('ההצעה בוטלה ונמחקה', 'success');
        router.back();
      }
    } catch (err) {
      captureError(err, { service: 'recipeDetail', op: 'cancelSubmission', recipeId: recipe.id });
      showToast('לא הצלחנו לבטל את השליחה. נסו שוב.', 'error');
    } finally {
      setBusyAction(null);
    }
  }, [
    recipe?.id,
    recipe?.authorId,
    recipe?.images,
    uid,
    isApproved,
    showToast,
    refreshSubmission,
    router,
  ]);

  const handleConfirmDelete = useCallback(async () => {
    if (!recipe?.id) return;
    setBusyAction('delete');
    try {
      await RecipeSubmissionService.deleteRecipe(recipe.id, {
        authorId: recipe.authorId || uid || undefined,
        images: recipe.images,
      });
      setConfirmDeleteOpen(false);
      setActionsSheetOpen(false);
      showToast('המתכון נמחק', 'success');
      if (recipe.stage === STAGE.TO_TRY) {
        router.replace({
          pathname: '/(tabs)/my-recipes',
          params: { view: STAGE.TO_TRY },
        });
      } else {
        router.replace('/(tabs)/my-recipes');
      }
    } catch (err) {
      captureError(err, { service: 'recipeDetail', op: 'deleteRecipe', recipeId: recipe.id });
      showToast('לא הצלחנו למחוק את המתכון. נסו שוב.', 'error');
    } finally {
      setBusyAction(null);
    }
  }, [recipe, uid, showToast]);

  const handleConfirmLeaveShared = useCallback(async () => {
    if (!recipe?.id || !uid) return;
    setBusyAction('leave-share');
    try {
      await RecipeShareService.remove(recipe.id, uid);
      setConfirmLeaveShareOpen(false);
      showToast('המתכון הוסר מהספרייה שלך', 'success');
      router.replace('/(tabs)/my-recipes');
    } catch (err) {
      captureError(err, { service: 'recipeDetail', op: 'leaveShare', recipeId: recipe.id });
      showToast('לא הצלחנו להסיר את המתכון. נסו שוב.', 'error');
    } finally {
      setBusyAction(null);
    }
  }, [recipe?.id, uid, showToast]);

  const handleOpenSuggestEdit = useCallback(() => {
    setActionsSheetOpen(false);
    if (suggestEditRenderer) {
      setSuggestEditOpen(true);
    } else {
      showToast('טופס הצעת העריכה יהיה זמין בקרוב', 'info');
    }
  }, [suggestEditRenderer, showToast]);

  const isFavorite = Boolean(recipe?.id && favoriteSet.has(recipe.id));
  const isInMeal = Boolean(recipe?.id && activeMealRecipeIds.includes(recipe.id));

  const handleToggleMeal = useCallback(async () => {
    if (!isAuthenticated || !uid) {
      setGuestPromptReason('meal');
      return;
    }
    if (!recipe?.id) return;
    setBusyAction('meal');
    try {
      if (isInMeal) {
        await ActiveMealService.removeFromMeal(uid, recipe.id);
        showToast('המתכון הוסר מהארוחה שלך', 'info');
      } else {
        const res = await ActiveMealService.addToMeal(uid, recipe.id, servings);
        if (res.success) {
          showToast('המתכון נוסף לארוחה שלך בהצלחה', 'success');
        } else if (res.reason === 'duplicate') {
          showToast('המתכון כבר נמצא בארוחה שלך', 'info');
        } else {
          showToast('שגיאה בהוספת המתכון לארוחה', 'error');
        }
      }
    } catch {
      showToast(isInMeal ? 'שגיאה בהסרת המתכון מהארוחה' : 'שגיאה בהוספת המתכון לארוחה', 'error');
    } finally {
      setBusyAction(null);
    }
  }, [isAuthenticated, uid, recipe?.id, isInMeal, servings, showToast]);
  const showActionsMenuBtn = Boolean(recipe && !notFound && isAuthenticated);
  const anyOverlayOpen =
    actionsSheetOpen ||
    shareSheetOpen ||
    shareFamilyOpen ||
    fullscreenVisible ||
    suggestEditOpen ||
    guestPromptReason !== null;

  return (
    <View testID="recipe-detail-screen" collapsable={false} style={styles.screen}>
      {/* Top Action Header */}
      <View
        style={[styles.topBar, { paddingTop: Math.max(insets.top, 8) }]}
        accessibilityElementsHidden={anyOverlayOpen}
        importantForAccessibility={anyOverlayOpen ? 'no-hide-descendants' : 'auto'}
      >
        <PressableScale
          variant="icon"
          testID="recipe-back-btn"
          accessibilityRole="button"
          accessibilityLabel="חזרה"
          hitSlop={4}
          onPress={handleBack}
          style={styles.headerIconBtn}
        >
          <Ionicons name="chevron-forward" size={22} color={colors.ink} />
        </PressableScale>

        {/* Smoothly Fading Recipe Title on Scroll */}
        <View style={styles.topBarTitleWrap} pointerEvents="none">
          {recipe && !notFound ? (
            <Animated.Text
              numberOfLines={1}
              ellipsizeMode="tail"
              style={[
                styles.topBarTitle,
                {
                  opacity: topBarTitleOpacity,
                  transform: [{ translateY: topBarTitleTranslateY }],
                },
              ]}
            >
              {recipe.name}
            </Animated.Text>
          ) : null}
        </View>

        <View style={styles.headerActionsGroup}>
          {recipe && !notFound ? (
            <>
              <PressableScale
                variant="icon"
                testID="recipe-fav-btn"
                accessibilityRole="button"
                accessibilityLabel={isFavorite ? 'הסר מהמועדפים' : 'הוסף למועדפים'}
                accessibilityState={{ selected: isFavorite }}
                hitSlop={4}
                onPress={() => {
                  void handleToggleFavorite();
                }}
                style={[styles.headerIconBtn, isFavorite && styles.headerIconBtnFavActive]}
              >
                <Ionicons
                  name={isFavorite ? 'heart' : 'heart-outline'}
                  size={20}
                  color={isFavorite ? colors.secondary : colors.ink2}
                />
              </PressableScale>

              <PressableScale
                variant="icon"
                testID="recipe-share-btn"
                accessibilityRole="button"
                accessibilityLabel="שיתוף המתכון"
                hitSlop={4}
                onPress={handleSharePress}
                style={styles.headerIconBtn}
              >
                <Ionicons name="share-social-outline" size={20} color={colors.ink2} />
              </PressableScale>
            </>
          ) : null}

          {showActionsMenuBtn ? (
            <PressableScale
              variant="icon"
              testID="recipe-actions-menu-btn"
              accessibilityRole="button"
              accessibilityLabel="פעולות על המתכון"
              hitSlop={4}
              onPress={() => setActionsSheetOpen(true)}
              style={styles.headerIconBtn}
            >
              <Ionicons name="ellipsis-vertical" size={20} color={colors.ink2} />
            </PressableScale>
          ) : null}
        </View>
      </View>

      {/* Main Content */}
      <View
        style={styles.bodyFlex}
        accessibilityElementsHidden={anyOverlayOpen}
        importantForAccessibility={anyOverlayOpen ? 'no-hide-descendants' : 'auto'}
      >
        {loading ? (
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={[
              styles.content,
              { paddingBottom: Math.max(insets.bottom, spacing.xl) + spacing.lg },
            ]}
            showsVerticalScrollIndicator={false}
          >
            <Skeleton width="35%" height={18} radius={radii.pill} />
            <Skeleton width="85%" height={34} radius={radii.sm} />
            <Skeleton width="100%" height={78} radius={radii.lg} />
            <Skeleton width="100%" height={240} radius={radii.xl} />
            <Skeleton width="100%" height={190} radius={radii.lg} />
          </ScrollView>
        ) : notFound || !recipe ? (
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={[
              styles.notFoundWrap,
              { paddingBottom: Math.max(insets.bottom, spacing.xl) },
            ]}
            showsVerticalScrollIndicator={false}
          >
            <Card testID="recipe-not-found-card" style={styles.notFoundCard}>
              <View style={styles.notFoundIconCircle}>
                <Ionicons name="restaurant-outline" size={34} color={colors.primaryDark} />
              </View>
              <Text style={styles.notFoundEyebrow} maxFontSizeMultiplier={1.25}>
                מתכון לא נמצא
              </Text>
              <Text style={styles.notFoundTitle}>המתכון הזה לא זמין</Text>
              <Text style={styles.notFoundBody}>
                ייתכן שהקישור שגוי, שהמתכון הוסר, או שהוא שמור כמתכון פרטי שרק בעליו יכולים לראות.
              </Text>

              <View style={styles.notFoundActions}>
                <Button
                  testID="not-found-categories-btn"
                  label="לכל המתכונים"
                  variant="primary"
                  onPress={() => router.replace('/(tabs)/categories')}
                  style={styles.notFoundActionBtn}
                />
                <Button
                  testID="not-found-home-btn"
                  label="לדף הבית"
                  variant="secondary"
                  onPress={() => router.replace('/(tabs)/home')}
                  style={styles.notFoundActionBtn}
                />
              </View>

              {!isAuthenticated ? (
                <View style={styles.notFoundLoginBox}>
                  <Text style={styles.notFoundLoginText}>
                    זה מתכון שלכם? מתכונים פרטיים מוצגים רק אחרי התחברות.
                  </Text>
                  <Button
                    testID="recipe-not-found-login-btn"
                    label="התחבר"
                    variant="outline"
                    size="sm"
                    onPress={() => router.push('/auth')}
                    icon={<Ionicons name="log-in-outline" size={16} color={colors.primaryDark} />}
                  />
                </View>
              ) : null}
            </Card>
          </ScrollView>
        ) : (
          <Animated.ScrollView
            style={styles.scroll}
            contentContainerStyle={[
              styles.content,
              { paddingBottom: Math.max(insets.bottom, spacing.xl) + spacing.xl },
            ]}
            showsVerticalScrollIndicator={false}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            scrollEventThrottle={16}
            onScroll={handleScroll}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={handleRefresh}
                tintColor={colors.primary}
                colors={[colors.primary]}
              />
            }
          >
            {/* Shared Private Recipe Banner (Recipient) */}
            {sharedBy && !isOwner && isPrivate ? (
              <SharedRecipeBanner
                authorName={sharedBy.authorName}
                onLeave={() => setConfirmLeaveShareOpen(true)}
                leaving={busyAction === 'leave-share'}
              />
            ) : null}

            {/* Owner Submission Lifecycle Banner (Prominent RejectionNoteBanner / Pending) */}
            {isOwner && isPrivate && submission !== undefined ? (
              <SubmissionActionsBar
                submission={submission}
                onCancelSubmission={() => setConfirmCancelSubOpen(true)}
                onResubmit={() => setConfirmResubmitOpen(true)}
                busy={busyAction === 'cancel-submit' || busyAction === 'resubmit'}
              />
            ) : null}

            {/* Author Draft Completeness Banner (Private Incomplete Recipes) */}
            {(() => {
              const completeness =
                isOwner && isPrivate && recipe ? getRecipeCompleteness(recipe) : null;
              if (!completeness || completeness.isComplete) return null;
              return (
                <View testID="recipe-draft-banner" style={styles.draftBanner}>
                  <View style={styles.draftBannerTextCol}>
                    <View style={styles.draftBannerTitleRow}>
                      <Ionicons name="create-outline" size={15} color={statusColors.pendingText} />
                      <Text style={styles.draftBannerTitle}>מתכון בטיוטה</Text>
                    </View>
                    <Text style={styles.draftBannerSub}>{completeness.summary}</Text>
                  </View>
                  <Button
                    testID="recipe-draft-complete-btn"
                    label="השלמה"
                    size="sm"
                    variant="primary"
                    onPress={() => {
                      router.push({
                        pathname: '/propose-recipe',
                        params: { editId: recipe.id, highlightMissing: '1' },
                      });
                    }}
                  />
                </View>
              );
            })()}

            {/* Shared Editorial Recipe Header, Photos, Action Bar, Cook Mode, Ingredients, Instructions, Media & Notes */}
            <RecipeContent
              recipe={recipe}
              role={role}
              isOwnerDraft={Boolean(
                isOwner && isPrivate && recipe && !getRecipeCompleteness(recipe).isComplete,
              )}
              onEditRecipe={() => handleOpenEdit(false)}
              servings={servings}
              onChangeServings={setServings}
              checkedIngredients={checkedIngredients}
              onToggleIngredient={handleToggleIngredient}
              activeStepIndex={activeStepIndex}
              onSelectStep={setActiveStepIndex}
              cookMode={cookMode}
              onToggleCookMode={handleToggleCookMode}
              onOpenFullscreen={handleOpenFullscreen}
              onTitleLayout={handleTitleLayout}
              mealAction={
                <PressableScale
                  variant="button"
                  testID="recipe-add-to-meal-btn"
                  accessibilityRole="button"
                  accessibilityLabel={isInMeal ? 'הסר מהארוחה שלי' : 'הוסף לארוחה שלי'}
                  accessibilityState={{ selected: isInMeal }}
                  disabled={busyAction === 'meal'}
                  onPress={() => {
                    void handleToggleMeal();
                  }}
                  style={[styles.mealActionPill, isInMeal && styles.mealActionPillActive]}
                >
                  {busyAction === 'meal' ? (
                    <ActivityIndicator size="small" color={colors.primaryDark} />
                  ) : (
                    <Ionicons
                      name={isInMeal ? 'checkmark-circle' : 'restaurant-outline'}
                      size={17}
                      color={isInMeal ? colors.primaryDark : colors.ink2}
                    />
                  )}
                  <Text
                    style={[styles.mealActionLabel, isInMeal && styles.mealActionLabelActive]}
                    numberOfLines={1}
                    maxFontSizeMultiplier={1.2}
                  >
                    {isInMeal ? 'בארוחה שלי' : 'הוסף לארוחה'}
                  </Text>
                </PressableScale>
              }
              headerStatusBadge={
                headerStatusMeta ? (
                  <View
                    testID="recipe-header-status-badge"
                    collapsable={false}
                    style={styles.inlineStatusWrap}
                  >
                    <View
                      style={[
                        styles.inlineStatusDot,
                        { backgroundColor: headerStatusMeta.dotColor },
                      ]}
                    />
                    <Text
                      style={[styles.inlineStatusText, { color: headerStatusMeta.textColor }]}
                      maxFontSizeMultiplier={1.2}
                    >
                      {headerStatusMeta.label}
                    </Text>
                  </View>
                ) : null
              }
            />

            {/* Related Published Recipes */}
            {relatedRecipes.length > 0 ? (
              <View style={styles.sectionBlock}>
                <Text style={styles.blockHeading}>מתכונים קשורים</Text>
                <View testID="related-recipes-section" collapsable={false}>
                  <RecipeStrip
                    recipes={relatedRecipes}
                    dense
                    favoriteIds={favoriteSet}
                    showFavorite
                    showAddToMeal={isAuthenticated}
                    onPressRecipe={(rel) => router.push(`/recipe/${rel.id}`)}
                    onToggleFavorite={(rel) => {
                      void handleToggleFavorite(rel.id);
                    }}
                    onAddToMeal={(rel) => {
                      void handleAddToMeal(rel.id, rel.servings);
                    }}
                  />
                </View>
              </View>
            ) : null}
          </Animated.ScrollView>
        )}
      </View>

      {/* Fullscreen Image & Step Video Viewer */}
      <FullscreenMediaModal
        visible={fullscreenVisible}
        items={fullscreenItems}
        initialIndex={fullscreenIndex}
        onClose={() => setFullscreenVisible(false)}
      />

      {/* Dedicated Share Menu Sheet */}
      <ShareMenuSheet
        visible={shareSheetOpen}
        mode={shareMode}
        recipe={recipe}
        servings={servings}
        onClose={() => setShareSheetOpen(false)}
        onOpenFamilyShare={() => setShareFamilyOpen(true)}
        onShowToast={showToast}
      />

      {/* Share With Family Picker Modal (Slice 04) */}
      {recipe ? (
        <ShareFamilyModal
          visible={shareFamilyOpen}
          recipeId={recipe.id}
          recipeName={recipe.name}
          authorId={uid || undefined}
          authorName={profile?.fullName || user?.displayName || undefined}
          url={buildCanonicalRecipeUrl(recipe.id)}
          onClose={() => setShareFamilyOpen(false)}
        />
      ) : null}

      {/* Owner & Signed-In Actions Sheet (⋮) */}
      <OwnerActionsSheet
        visible={actionsSheetOpen}
        recipe={recipe}
        submission={submission}
        isOwner={isOwner}
        isAuthenticated={isAuthenticated}
        isUserToTry={Boolean(recipe?.id && toTryIds.includes(recipe.id))}
        busyAction={busyAction}
        onClose={() => setActionsSheetOpen(false)}
        onMarkTested={() => {
          void handleMarkTested();
        }}
        onMarkToTry={() => {
          void handleMarkToTry();
        }}
        onToggleUserToTry={() => {
          void handleToggleUserToTry();
        }}
        onEdit={() => handleOpenEdit(false)}
        onShareFamily={() => {
          setActionsSheetOpen(false);
          setShareFamilyOpen(true);
        }}
        onSubmitForApproval={() => {
          setActionsSheetOpen(false);
          if (recipe && !getRecipeCompleteness(recipe).isComplete) {
            setPublishBlockedOpen(true);
            return;
          }
          setConfirmSubmitOpen(true);
        }}
        onSuggestEdit={handleOpenSuggestEdit}
        onDelete={() => {
          setActionsSheetOpen(false);
          setConfirmDeleteOpen(true);
        }}
      />

      {/* Suggest Edit Extension Slot (plugged by Slice 06) */}
      {suggestEditRenderer && recipe
        ? suggestEditRenderer({
            visible: suggestEditOpen,
            recipeId: recipe.id,
            recipe,
            onClose: () => setSuggestEditOpen(false),
            onSubmitted: () => {
              setSuggestEditOpen(false);
            },
          })
        : null}

      {/* Publish-Blocked Dialog when attempting to submit an incomplete draft */}
      <ConfirmDialog
        visible={publishBlockedOpen}
        title="כדי לפרסם יש להשלים את המתכון"
        message="מתכונים בספר המשפחתי כוללים את כל הפרטים הנדרשים. הפרטים שעדיין חסרים:"
        confirmLabel="לעריכה והשלמה"
        cancelLabel="סגירה"
        confirmTestID="publish-blocked-edit-btn"
        onConfirm={() => {
          setPublishBlockedOpen(false);
          if (recipe) {
            router.push({
              pathname: '/propose-recipe',
              params: { editId: recipe.id, highlightMissing: '1' },
            });
          }
        }}
        onCancel={() => setPublishBlockedOpen(false)}
      >
        {recipe ? (
          <View style={styles.missingChipsWrap}>
            {getRecipeCompleteness(recipe).missingFields.map((field) => (
              <View key={field.key} style={styles.missingChip}>
                <Text style={styles.missingChipText}>{field.label}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </ConfirmDialog>

      {/* Confirm: Submit Private Recipe for Approval */}
      <ConfirmDialog
        visible={confirmSubmitOpen}
        title="לשלוח לספר המשפחתי?"
        message={
          (recipe?.stage === STAGE.TO_TRY
            ? 'עוד לא ניסיתם את המתכון — אפשר לשלוח בכל זאת, אבל כדאי לנסות קודם. '
            : '') + 'מנהל יעבור על המתכון ויאשר אותו. עד אז הוא נשאר פרטי ואפשר להמשיך לערוך.'
        }
        confirmLabel="שליחה"
        cancelLabel="ביטול"
        loading={busyAction === 'submit'}
        confirmTestID="confirm-submit-approval-btn"
        onConfirm={() => {
          void handleConfirmSubmitForApproval();
        }}
        onCancel={() => setConfirmSubmitOpen(false)}
      />

      {/* Confirm: Cancel Pending Submission */}
      <ConfirmDialog
        visible={confirmCancelSubOpen}
        title="לבטל את השליחה?"
        message={
          isApproved
            ? 'המתכון יוסר מתור האישור ויישאר פרטי בספרייה שלכם.'
            : 'הצעת המתכון והתמונות שלה יימחקו. אי אפשר לבטל את זה.'
        }
        confirmLabel={isApproved ? 'ביטול השליחה' : 'מחיקת ההצעה'}
        destructive={!isApproved}
        cancelLabel="חזרה"
        loading={busyAction === 'cancel-submit'}
        confirmTestID="confirm-cancel-submission-btn"
        onConfirm={() => {
          void handleConfirmCancelSubmission();
        }}
        onCancel={() => setConfirmCancelSubOpen(false)}
      />

      {/* Confirm: Resubmit Rejected Recipe (Direct Resubmit or Edit + Resubmit) */}
      <ConfirmDialog
        visible={confirmResubmitOpen}
        title="עריכה ושליחה מחדש"
        message="אפשר לשלוח את המתכון שוב לאישור מנהל עכשיו, או לפתוח את עורך המתכון לעדכון פרטים לפני השליחה."
        confirmLabel="שליחה מחדש"
        cancelLabel="ביטול"
        loading={busyAction === 'resubmit'}
        confirmTestID="confirm-direct-resubmit-btn"
        onConfirm={() => {
          void handleDirectResubmit();
        }}
        onCancel={() => setConfirmResubmitOpen(false)}
      >
        <Button
          testID="resubmit-open-editor-btn"
          label="פתיחה בעורך המתכון"
          variant="outline"
          size="sm"
          fullWidth
          onPress={() => handleOpenEdit(true)}
          icon={<Ionicons name="create-outline" size={16} color={colors.primaryDark} />}
        />
      </ConfirmDialog>

      {/* Confirm: Delete Private Recipe */}
      <ConfirmDialog
        visible={confirmDeleteOpen}
        title="למחוק את המתכון?"
        message={`״${recipe?.name || ''}״ יימחק מהספרייה שלכם יחד עם התמונות שלו. אי אפשר לבטל את זה.`}
        confirmLabel="מחיקה"
        cancelLabel="ביטול"
        destructive
        loading={busyAction === 'delete'}
        confirmTestID="confirm-delete-recipe-btn"
        onConfirm={() => {
          void handleConfirmDelete();
        }}
        onCancel={() => setConfirmDeleteOpen(false)}
      />

      {/* Confirm: Leave Shared Recipe */}
      <ConfirmDialog
        visible={confirmLeaveShareOpen}
        title="להסיר מהספרייה שלך?"
        message="המתכון יוסר מרשימת המתכונים ששותפו איתך. תמיד אפשר לבקש מהמחבר לשתף שוב."
        confirmLabel="הסרה"
        cancelLabel="ביטול"
        destructive
        loading={busyAction === 'leave-share'}
        confirmTestID="confirm-leave-shared-btn"
        onConfirm={() => {
          void handleConfirmLeaveShared();
        }}
        onCancel={() => setConfirmLeaveShareOpen(false)}
      />

      {/* Guest Auth Prompt (Favorite or Add to Meal) */}
      <ConfirmDialog
        testID="recipe-guest-auth-dialog"
        visible={guestPromptReason !== null}
        title={
          guestPromptReason === 'meal'
            ? 'התחברו כדי לתכנן ארוחה'
            : 'התחברו כדי לשמור מתכונים מועדפים'
        }
        message={
          guestPromptReason === 'meal'
            ? 'כדי להוסיף מתכונים ל״הארוחה שלי״ וליצור רשימת מצרכים, יש להתחבר לחשבון.'
            : 'כדי לשמור מתכונים למועדפים ולחזור אליהם בקלות במטבח, יש להתחבר לחשבון.'
        }
        confirmLabel="התחברות"
        cancelLabel="ביטול"
        onConfirm={() => {
          setGuestPromptReason(null);
          router.push('/auth');
        }}
        onCancel={() => setGuestPromptReason(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.surface0,
  },
  bodyFlex: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
    backgroundColor: colors.surface0,
  },
  topBarTitleWrap: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  topBarTitle: {
    fontSize: 25,
    lineHeight: 30,
    ...fontStyles.display,
    color: colors.ink,
    textAlign: 'left',
  },
  inlineStatusWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  inlineStatusDot: {
    width: 7,
    height: 7,
    borderRadius: radii.pill,
  },
  inlineStatusText: {
    fontSize: 13,
    ...fontStyles.bodyMedium,
    includeFontPadding: false,
  },
  headerActionsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flexShrink: 0,
  },
  mealActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radii.pill,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
  },
  mealActionPillActive: {
    backgroundColor: statusColors.approvedBg,
    borderColor: colors.primary,
  },
  mealActionLabel: {
    fontSize: 13.5,
    ...fontStyles.bodyBold,
    color: colors.ink,
    includeFontPadding: false,
  },
  mealActionLabelActive: {
    color: colors.primaryDark,
  },
  headerIconBtn: {
    width: 40,
    height: 40,
    borderRadius: radii.pill,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerIconBtnFavActive: {
    backgroundColor: statusColors.rejectedBg,
    borderColor: colors.secondaryLight,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    gap: spacing.sm,
  },
  sectionBlock: {
    gap: spacing.md,
  },
  blockHeading: {
    fontSize: typeScale.step2,
    ...fontStyles.heading,
    color: colors.ink,
    textAlign: 'left',
  },
  notFoundWrap: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: spacing.lg,
  },
  notFoundCard: {
    alignItems: 'center',
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  notFoundIconCircle: {
    width: 68,
    height: 68,
    borderRadius: radii.pill,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  notFoundEyebrow: {
    fontSize: 12,
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
    includeFontPadding: false,
  },
  notFoundTitle: {
    fontSize: typeScale.step3,
    ...fontStyles.heading,
    color: colors.ink,
    textAlign: 'center',
  },
  notFoundBody: {
    fontSize: typeScale.step0,
    ...fontStyles.body,
    color: colors.ink3,
    textAlign: 'center',
    lineHeight: 22,
  },
  notFoundActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    width: '100%',
    marginTop: spacing.md,
  },
  notFoundActionBtn: {
    flex: 1,
  },
  notFoundLoginBox: {
    width: '100%',
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
    alignItems: 'center',
    gap: spacing.sm,
  },
  notFoundLoginText: {
    fontSize: 13.5,
    ...fontStyles.body,
    color: colors.ink2,
    textAlign: 'center',
    lineHeight: 20,
  },
  draftBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    backgroundColor: statusColors.pendingBg,
    borderWidth: 1,
    borderColor: colors.caution,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  draftBannerTextCol: {
    flex: 1,
    gap: 2,
  },
  draftBannerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  draftBannerTitle: {
    fontSize: 13.5,
    ...fontStyles.bodyBold,
    color: statusColors.pendingText,
  },
  draftBannerSub: {
    fontSize: 12,
    ...fontStyles.body,
    color: colors.ink2,
    textAlign: 'left',
  },
  missingChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginBottom: spacing.xs,
  },
  missingChip: {
    backgroundColor: statusColors.pendingBg,
    borderWidth: 1,
    borderColor: colors.caution,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
  },
  missingChipText: {
    fontSize: 12,
    ...fontStyles.bodyBold,
    color: statusColors.pendingText,
  },
});
