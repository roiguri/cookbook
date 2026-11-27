import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  I18nManager,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { isBuiltAvatarUrl } from '@cookbook/core/avatar/avatar-url';
import { CATEGORY_IDS, CATEGORY_MAP, STAGE } from '@cookbook/core/recipe-model';
import { colors, fontStyles, radii, shadows, spacing, statusColors, typeScale } from '@/theme';
import {
  Badge,
  Card,
  ConfirmDialog,
  HorizontalFadeScroll,
  PressableScale,
  useToast,
} from '@/components/ui';
import { RecipeStrip } from '@/components/browse';
import { getCategoryImage } from '@/utils/category-images';
import { APP_VARIANT, IS_DTU_MODE, checkDtuConnection } from '@/services/dtu-health-service';
import { getE2eTelemetrySummary, subscribeTelemetry } from '@/services/logger';
import { RecipeService, type RecipeDoc } from '@/services/recipes/recipe-service';
import { FavoritesService } from '@/services/users/favorites-service';
import { ActiveMealService } from '@/services/meals/active-meal-service';
import { useEasterEgg } from '@/context/EasterEggContext';
import { useNavBadges } from '@/context/NavBadgesContext';
import { useSession } from '@/context/SessionContext';

const FEATURED_LIMIT = 4;
const NEXT_STRIP_LIMIT = 4;
const HIDE_TO_TRY_STATUSES = [STAGE.TO_TRY];

const APP_LOGO_BY_VARIANT = {
  staging: require('../../assets/icons/staging/wooden-spoon-512.png'),
  production: require('../../assets/icons/prod/wooden-spoon-512.png'),
  e2e: require('../../assets/icons/dev/wooden-spoon-512.png'),
} as const;

const CategoryTile = React.memo(function CategoryTile({
  catId,
  label,
  onPress,
}: {
  catId: string;
  label: string;
  onPress: (catId: string) => void;
}) {
  const categoryImage = getCategoryImage(catId);
  return (
    <PressableScale
      variant="card"
      testID={`home-category-tile-${catId}`}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => onPress(catId)}
      style={[styles.categoryTile, shadows.level1]}
    >
      <View style={styles.categoryImageWrap}>
        {categoryImage ? (
          <Image source={categoryImage} style={styles.categoryJarImage} contentFit="cover" />
        ) : (
          <Ionicons name="restaurant-outline" size={26} color={colors.ink3} />
        )}
      </View>
      <Text style={styles.categoryTileLabel} numberOfLines={2} maxFontSizeMultiplier={1.2}>
        {label}
      </Text>
    </PressableScale>
  );
});

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { user, profile, role, isAuthenticated, isApproved, isManager } = useSession();
  const { activeMealCount, pendingReviewCount, refreshManagerCounts } = useNavBadges();
  const { registerLogoTap, glowLevel } = useEasterEgg();
  const { showToast } = useToast();

  const [dtuText, setDtuText] = useState('DTU: בודק חיבור...');
  const [telemetrySummary, setTelemetrySummary] = useState(getE2eTelemetrySummary());

  const [featuredRecipes, setFeaturedRecipes] = useState<RecipeDoc[]>([]);
  const [loadingFeatured, setLoadingFeatured] = useState(true);

  const [nextRecipes, setNextRecipes] = useState<RecipeDoc[]>([]);
  const [loadingNext, setLoadingNext] = useState(false);

  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [loginPromptVisible, setLoginPromptVisible] = useState(false);

  const favoriteIdsRef = useRef<string[]>([]);
  favoriteIdsRef.current = favoriteIds;
  const hasLoadedNextForUidRef = useRef<string | null>(null);
  const logoScale = useRef(new Animated.Value(1)).current;

  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  useEffect(() => {
    Animated.spring(logoScale, {
      toValue: glowLevel === 0 ? 1 : 1 + glowLevel * 0.06,
      useNativeDriver: true,
      bounciness: 10,
    }).start();
  }, [glowLevel, logoScale]);

  useEffect(() => {
    const unsub = subscribeTelemetry(() => setTelemetrySummary(getE2eTelemetrySummary()));
    return unsub;
  }, []);

  useEffect(() => {
    if (!IS_DTU_MODE) return;
    let active = true;
    checkDtuConnection().then((res) => {
      if (!active) return;
      setDtuText(res.connected ? `DTU: מחובר (${res.profile || 'ready'})` : 'DTU: לא זמין');
    });
    return () => {
      active = false;
    };
  }, []);

  const loadFeatured = useCallback(async () => {
    try {
      const list = await RecipeService.listPublished({
        orderBy: ['creationTime', 'desc'],
        limit: FEATURED_LIMIT,
      });
      setFeaturedRecipes(list);
    } catch {
      // Keep prior state or empty gracefully
    } finally {
      setLoadingFeatured(false);
    }
  }, []);

  const loadNext = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!isAuthenticated || !isApproved || !user?.uid) {
        hasLoadedNextForUidRef.current = null;
        setNextRecipes([]);
        setLoadingNext(false);
        return;
      }
      const alreadyLoadedForUser = hasLoadedNextForUidRef.current === user.uid;
      if (!opts?.silent && !alreadyLoadedForUser) {
        setLoadingNext(true);
      }
      try {
        const toTry = await RecipeService.listMine(user.uid, { stage: STAGE.TO_TRY });
        hasLoadedNextForUidRef.current = user.uid;
        setNextRecipes(toTry);
      } catch {
        if (!alreadyLoadedForUser) {
          setNextRecipes([]);
        }
      } finally {
        setLoadingNext(false);
      }
    },
    [isAuthenticated, isApproved, user?.uid],
  );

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

  // Single focus-driven refresh handles both initial mount and tab return without duplicate queries
  // or skeleton flashing on already-loaded personal recipes.
  useFocusEffect(
    useCallback(() => {
      void loadFeatured();
      if (isAuthenticated && user?.uid) {
        void loadFavorites();
        if (isApproved) {
          void loadNext({ silent: hasLoadedNextForUidRef.current === user.uid });
        } else {
          hasLoadedNextForUidRef.current = null;
          setNextRecipes([]);
          setLoadingNext(false);
        }
        if (isManager) {
          void refreshManagerCounts();
        }
      } else {
        hasLoadedNextForUidRef.current = null;
        setNextRecipes([]);
        setFavoriteIds([]);
        setLoadingNext(false);
      }
    }, [
      isAuthenticated,
      isApproved,
      isManager,
      user?.uid,
      loadFeatured,
      loadFavorites,
      loadNext,
      refreshManagerCounts,
    ]),
  );

  // Stay synchronized immediately with favorites toggled on Categories or My Recipes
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

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        loadFeatured(),
        loadNext({ silent: true }),
        loadFavorites(),
        isManager ? refreshManagerCounts() : Promise.resolve(),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [loadFeatured, loadNext, loadFavorites, isManager, refreshManagerCounts]);

  const handlePressRecipe = useCallback((recipe: RecipeDoc) => {
    router.push(`/recipe/${recipe.id}`);
  }, []);

  const handlePressCategory = useCallback((catId: string) => {
    router.push({
      pathname: '/(tabs)/categories',
      params: { category: catId },
    });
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

  const rtlLabel = I18nManager.isRTL ? 'RTL: פעיל' : 'RTL: כבוי';
  const showNextAllLink = nextRecipes.length > 2;
  const showNextAddTile = !loadingNext && nextRecipes.length < NEXT_STRIP_LIMIT;
  const displayName = profile?.fullName || user?.displayName || '';
  const firstName = displayName.trim().split(/\s+/)[0] || '';
  const initial = displayName.trim() ? displayName.trim().charAt(0).toUpperCase() : '';
  const avatarUrl = profile?.avatarUrl || null;
  const builtAvatar = isBuiltAvatarUrl(avatarUrl);
  const nextSlice = useMemo(() => nextRecipes.slice(0, NEXT_STRIP_LIMIT), [nextRecipes]);

  const nextAddTileNode = useMemo(
    () =>
      showNextAddTile ? (
        <PressableScale
          variant="card"
          testID="home-next-add-tile"
          accessibilityRole="button"
          accessibilityLabel="מתכון חדש"
          onPress={() => router.push('/propose-recipe')}
          style={[styles.addTile, nextRecipes.length === 0 && styles.addTileAlone]}
        >
          <View style={styles.addTileIcon}>
            <Ionicons name="add" size={22} color={colors.primaryDark} />
          </View>
          <Text style={styles.addTileTitle}>מתכון חדש</Text>
          <Text style={styles.addTileText}>
            מצאתם מתכון שתרצו לנסות? כתבו אותו או ייבאו מקישור, והוא יחכה כאן.
          </Text>
        </PressableScale>
      ) : null,
    [showNextAddTile, nextRecipes.length],
  );

  return (
    <View style={styles.root}>
      <ScrollView
        testID="home-screen"
        style={styles.screen}
        contentContainerStyle={[
          styles.content,
          { paddingTop: Math.max(insets.top, spacing.sm) + spacing.xs },
          isAuthenticated && styles.contentWithFab,
        ]}
        showsVerticalScrollIndicator={false}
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
      >
        {/* Compact Scrolling Top Header (Wooden Spoon Easter Egg + Greeting + Profile) */}
        <View testID="home-hero" style={styles.topHeader}>
          <View style={styles.topHeaderRow}>
            <View style={styles.greetingCluster}>
              <Pressable
                testID="brand-logo"
                onPress={registerLogoTap}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="ספר המתכונים"
                style={styles.brandTapTarget}
              >
                <Animated.View
                  style={[
                    styles.logoWrap,
                    glowLevel === 1 && styles.logoGlow1,
                    glowLevel === 2 && styles.logoGlow2,
                    glowLevel === 3 && styles.logoGlow3,
                    { transform: [{ scale: logoScale }] },
                  ]}
                >
                  <Image
                    source={APP_LOGO_BY_VARIANT[APP_VARIANT] || APP_LOGO_BY_VARIANT.staging}
                    style={styles.logoMark}
                    contentFit="contain"
                  />
                </Animated.View>
              </Pressable>

              <Text testID="home-hero-title" style={styles.greetingTitle} numberOfLines={1}>
                {firstName ? `שלום ${firstName}!` : 'מה נבשל היום?'}
              </Text>
            </View>

            {user ? (
              <PressableScale
                variant="icon"
                testID="auth-open-btn"
                onPress={() => router.push('/auth')}
                accessibilityRole="button"
                accessibilityLabel="הפרופיל שלי"
                style={[
                  styles.avatarBtn,
                  styles.avatarSignedIn,
                  builtAvatar && styles.avatarBuiltRing,
                ]}
              >
                {avatarUrl ? (
                  <Image
                    source={{ uri: avatarUrl }}
                    style={styles.avatarImage}
                    contentFit={builtAvatar ? 'contain' : 'cover'}
                  />
                ) : (
                  <Text style={styles.avatarInitial} allowFontScaling={false}>
                    {initial || 'ש'}
                  </Text>
                )}
              </PressableScale>
            ) : (
              <PressableScale
                variant="button"
                testID="auth-open-btn"
                onPress={() => router.push('/auth')}
                accessibilityRole="button"
                accessibilityLabel="התחברות"
                hitSlop={4}
                style={styles.guestPillBtn}
              >
                <Ionicons name="person-outline" size={15} color={colors.primaryDark} />
                <Text style={styles.guestLabel} maxFontSizeMultiplier={1.2}>
                  התחברות
                </Text>
              </PressableScale>
            )}
          </View>

          {/* Slim Search Pill */}
          <PressableScale
            variant="button"
            testID="home-hero-search"
            accessibilityRole="search"
            accessibilityLabel="חיפוש מתכונים"
            onPress={() =>
              router.push({
                pathname: '/(tabs)/categories',
                params: { focusSearch: String(Date.now()) },
              })
            }
            style={[styles.heroSearchBar, shadows.level1]}
          >
            <Ionicons name="search-outline" size={18} color={colors.ink3} />
            <Text style={styles.heroSearchPlaceholder} numberOfLines={1}>
              חיפוש מתכונים, מרכיבים או תגיות...
            </Text>
          </PressableScale>

          {/* Zero-Shift Fixed-Height Quick-Actions Strip (Signed-in Users) */}
          {isAuthenticated ? (
            <HorizontalFadeScroll
              containerStyle={styles.fullBleedStrip}
              contentContainerStyle={styles.quickActionsRow}
              style={styles.quickActionsScroll}
            >
              <PressableScale
                variant="button"
                testID="home-active-meal-banner"
                accessibilityRole="button"
                accessibilityLabel={
                  activeMealCount > 0 ? `הארוחה שלי (${activeMealCount} מתכונים)` : 'הארוחה שלי'
                }
                hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                onPress={() => router.push('/my-meal')}
                style={[styles.quickPill, activeMealCount > 0 && styles.quickPillMealActive]}
              >
                <Ionicons
                  name="restaurant-outline"
                  size={16}
                  color={activeMealCount > 0 ? colors.primaryDark : colors.ink2}
                />
                <Text
                  style={[
                    styles.quickPillLabel,
                    activeMealCount > 0 && styles.quickPillLabelMealActive,
                  ]}
                  maxFontSizeMultiplier={1.2}
                >
                  הארוחה שלי
                </Text>
                {activeMealCount > 0 ? (
                  <View style={[styles.quickCountDot, styles.quickCountDotMeal]}>
                    <Text style={styles.quickCountText} allowFontScaling={false}>
                      {activeMealCount}
                    </Text>
                  </View>
                ) : null}
              </PressableScale>

              {isApproved ? (
                <PressableScale
                  variant="button"
                  testID="home-grandma-card"
                  accessibilityRole="button"
                  accessibilityLabel="המטעמים של סבתא"
                  hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                  onPress={() => router.push('/grandmas-cooking')}
                  style={styles.quickPill}
                >
                  <Ionicons name="book-outline" size={16} color={colors.primaryDark} />
                  <Text style={styles.quickPillLabel} maxFontSizeMultiplier={1.2}>
                    המטעמים של סבתא
                  </Text>
                </PressableScale>
              ) : null}

              {isManager ? (
                <PressableScale
                  variant="button"
                  testID="home-manager-pending-banner"
                  accessibilityRole="button"
                  accessibilityLabel={
                    pendingReviewCount > 0
                      ? `ממשק ניהול (${pendingReviewCount} ממתינים)`
                      : 'ממשק ניהול'
                  }
                  hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                  onPress={() => router.push('/dashboard')}
                  style={[
                    styles.quickPill,
                    pendingReviewCount === 0 && styles.quickPillCompactIcon,
                    pendingReviewCount > 0 && styles.quickPillManagerActive,
                  ]}
                >
                  <Ionicons
                    name="shield-checkmark-outline"
                    size={17}
                    color={pendingReviewCount > 0 ? colors.secondary : colors.ink2}
                  />
                  {pendingReviewCount > 0 ? (
                    <View style={[styles.quickCountDot, styles.quickCountDotManager]}>
                      <Text style={styles.quickCountText} allowFontScaling={false}>
                        {pendingReviewCount}
                      </Text>
                    </View>
                  ) : null}
                </PressableScale>
              ) : null}
            </HorizontalFadeScroll>
          ) : null}
        </View>

        {/* Horizontal RTL Category Strip (all 10 CATEGORY_IDS) */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>קטגוריות</Text>
            <PressableScale
              variant="button"
              testID="home-browse-all-btn"
              hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
              onPress={() => router.navigate('/(tabs)/categories')}
              style={styles.sectionLink}
            >
              <Text style={styles.sectionLinkText} maxFontSizeMultiplier={1.25}>
                לכל המתכונים
              </Text>
              <Ionicons name="chevron-back" size={15} color={colors.primaryDark} />
            </PressableScale>
          </View>

          <HorizontalFadeScroll
            containerStyle={styles.fullBleedStrip}
            contentContainerStyle={styles.categoryScroll}
          >
            {CATEGORY_IDS.map((catId) => (
              <CategoryTile
                key={catId}
                catId={catId}
                label={CATEGORY_MAP[catId] || catId}
                onPress={handlePressCategory}
              />
            ))}
          </HorizontalFadeScroll>
        </View>

        {/* Personal "Next in the Kitchen" Strip (approved & manager only) */}
        {isAuthenticated && isApproved ? (
          <View testID="home-next-section" style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>הבא בתור במטבח</Text>
              {showNextAllLink ? (
                <PressableScale
                  variant="button"
                  testID="home-next-all-link"
                  hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
                  onPress={() =>
                    router.push({
                      pathname: '/(tabs)/my-recipes',
                      params: { view: STAGE.TO_TRY },
                    })
                  }
                  style={styles.sectionLink}
                >
                  <Text style={styles.sectionLinkText} maxFontSizeMultiplier={1.25}>
                    הכל
                  </Text>
                  <Ionicons name="chevron-back" size={15} color={colors.primaryDark} />
                </PressableScale>
              ) : null}
            </View>

            <RecipeStrip
              recipes={nextSlice}
              loading={loadingNext}
              compactIfNoImages
              hideStatuses={HIDE_TO_TRY_STATUSES}
              favoriteIds={favoriteSet}
              showFavorite
              showAddToMeal={isAuthenticated}
              onPressRecipe={handlePressRecipe}
              onToggleFavorite={handleToggleFavorite}
              onAddToMeal={handleAddToMeal}
              afterSlotFullWidth={nextRecipes.length === 0}
              afterSlot={nextAddTileNode}
            />
          </View>
        ) : null}

        {/* Featured / Newest Published Strip */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>מתכונים חדשים</Text>
            <PressableScale
              variant="button"
              testID="home-featured-all-link"
              hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
              onPress={() => router.navigate('/(tabs)/categories')}
              style={styles.sectionLink}
            >
              <Text style={styles.sectionLinkText} maxFontSizeMultiplier={1.25}>
                כל המתכונים
              </Text>
              <Ionicons name="chevron-back" size={15} color={colors.primaryDark} />
            </PressableScale>
          </View>

          <RecipeStrip
            testID="home-featured-strip"
            recipes={featuredRecipes}
            loading={loadingFeatured}
            favoriteIds={favoriteSet}
            showFavorite
            showAddToMeal={isAuthenticated}
            onPressRecipe={handlePressRecipe}
            onToggleFavorite={handleToggleFavorite}
            onAddToMeal={handleAddToMeal}
          />
        </View>

        {/* DTU & Zero-PII Telemetry Diagnostic Bar (APP_VARIANT=e2e only) */}
        {IS_DTU_MODE ? (
          <Card style={styles.e2eBar} elevated={false}>
            <View style={styles.e2eRow}>
              <Badge label={role} tone="neutral" />
              <Text testID="dtu-status-indicator" style={styles.e2eText}>
                {dtuText} · {rtlLabel} · {APP_VARIANT}
              </Text>
            </View>
            <Text testID="e2e-telemetry-status" style={styles.e2eMeta}>
              {telemetrySummary}
            </Text>
          </Card>
        ) : null}
      </ScrollView>

      {/* Thumb-Reachable Bottom FAB for Creating / Proposing a Recipe */}
      {isAuthenticated ? (
        <PressableScale
          variant="button"
          testID="header-add-recipe-btn"
          accessibilityRole="button"
          accessibilityLabel={isApproved ? 'מתכון חדש' : 'הצעת מתכון'}
          onPress={() => router.push('/propose-recipe')}
          style={styles.fab}
        >
          <Ionicons name="add" size={28} color={colors.buttonColor} />
        </PressableScale>
      ) : null}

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
  root: {
    flex: 1,
    backgroundColor: colors.surface0,
  },
  screen: {
    flex: 1,
    backgroundColor: colors.surface0,
  },
  content: {
    paddingHorizontal: spacing.lg,
    gap: spacing.lg,
    paddingBottom: spacing['2xl'],
  },
  contentWithFab: {
    paddingBottom: 92,
  },
  topHeader: {
    gap: spacing.sm,
  },
  topHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    minHeight: 40,
  },
  greetingCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
    minWidth: 0,
  },
  brandTapTarget: {
    flexShrink: 0,
  },
  logoWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  logoGlow1: {
    borderColor: colors.primaryBright,
    backgroundColor: statusColors.approvedBg,
  },
  logoGlow2: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryBright,
  },
  logoGlow3: {
    borderColor: colors.caution,
    backgroundColor: colors.primaryBright,
  },
  logoMark: {
    width: 32,
    height: 32,
    borderRadius: 16,
  },
  greetingTitle: {
    flex: 1,
    fontSize: typeScale.step2,
    ...fontStyles.heading,
    color: colors.ink,
    textAlign: 'left',
  },
  avatarBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    flexShrink: 0,
  },
  avatarSignedIn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.primary,
  },
  avatarBuiltRing: {
    borderWidth: 2,
    borderColor: colors.primaryDark,
    backgroundColor: colors.surface1,
  },
  avatarImage: {
    width: 38,
    height: 38,
    borderRadius: 19,
  },
  avatarInitial: {
    color: colors.buttonColor,
    fontSize: typeScale.step0,
    ...fontStyles.bodyBold,
    includeFontPadding: false,
  },
  guestPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 36,
    paddingHorizontal: 13,
    borderRadius: radii.pill,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.primary,
    flexShrink: 0,
  },
  guestLabel: {
    color: colors.primaryDark,
    fontSize: 13,
    ...fontStyles.bodyBold,
    includeFontPadding: false,
  },
  heroSearchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface1,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    minHeight: 44,
    paddingHorizontal: spacing.md,
  },
  heroSearchPlaceholder: {
    flex: 1,
    fontSize: typeScale.step0,
    ...fontStyles.body,
    color: colors.ink3,
    textAlign: 'left',
    includeFontPadding: false,
  },
  fullBleedStrip: {
    marginHorizontal: -spacing.lg,
  },
  quickActionsScroll: {
    flexGrow: 0,
  },
  quickActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    height: 40,
  },
  quickPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 38,
    paddingHorizontal: 12,
    borderRadius: radii.pill,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
  },
  quickPillCompactIcon: {
    width: 38,
    paddingHorizontal: 0,
  },
  quickPillMealActive: {
    backgroundColor: statusColors.approvedBg,
    borderColor: colors.primary,
  },
  quickPillManagerActive: {
    backgroundColor: statusColors.rejectedBg,
    borderColor: colors.secondaryLight,
    paddingHorizontal: 10,
  },
  quickPillLabel: {
    fontSize: 13,
    ...fontStyles.bodyMedium,
    color: colors.ink,
    includeFontPadding: false,
  },
  quickPillLabelMealActive: {
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
  },
  quickCountDot: {
    minWidth: 20,
    height: 20,
    borderRadius: radii.pill,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickCountDotMeal: {
    backgroundColor: colors.primaryDark,
  },
  quickCountDotManager: {
    backgroundColor: colors.secondary,
  },
  quickCountText: {
    fontSize: 11,
    ...fontStyles.bodyBold,
    color: colors.buttonColor,
    includeFontPadding: false,
  },
  section: {
    gap: spacing.sm,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  sectionTitle: {
    fontSize: typeScale.step2,
    ...fontStyles.heading,
    color: colors.ink,
    textAlign: 'left',
  },
  sectionLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  sectionLinkText: {
    fontSize: typeScale.stepMinus1,
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
    includeFontPadding: false,
  },
  categoryScroll: {
    gap: spacing.sm,
    paddingVertical: 2,
    paddingHorizontal: spacing.lg,
  },
  categoryTile: {
    width: 96,
    backgroundColor: colors.surface1,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: spacing.xs,
    paddingBottom: spacing.sm,
    alignItems: 'center',
    gap: spacing.xs,
  },
  categoryImageWrap: {
    width: 80,
    height: 80,
    borderRadius: radii.md,
    backgroundColor: colors.surface2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryJarImage: {
    width: '100%',
    height: '100%',
  },
  categoryTileLabel: {
    fontSize: 12,
    ...fontStyles.bodyMedium,
    color: colors.ink,
    textAlign: 'center',
    lineHeight: 16,
    includeFontPadding: false,
  },
  addTile: {
    flex: 1,
    minHeight: 150,
    backgroundColor: colors.surface1,
    borderRadius: radii.lg,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    padding: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  addTileAlone: {
    width: '100%',
    minHeight: 132,
  },
  addTileIcon: {
    width: 40,
    height: 40,
    borderRadius: radii.pill,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  addTileTitle: {
    fontSize: typeScale.step1,
    ...fontStyles.heading,
    color: colors.primaryDark,
    textAlign: 'center',
  },
  addTileText: {
    fontSize: 12.5,
    ...fontStyles.body,
    color: colors.ink3,
    textAlign: 'center',
    lineHeight: 18,
  },
  fab: {
    position: 'absolute',
    bottom: spacing.lg,
    end: spacing.lg,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primaryDark,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow:
      '0px 10px 24px -4px rgba(31, 29, 24, 0.34), 0px 4px 10px -2px rgba(45, 79, 28, 0.30), 0px 1px 3px 0px rgba(31, 29, 24, 0.22)',
  },
  e2eBar: {
    backgroundColor: colors.surface2,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: 4,
  },
  e2eRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  e2eText: {
    fontSize: 12,
    ...fontStyles.bodyMedium,
    color: colors.ink2,
    flex: 1,
    textAlign: 'left',
  },
  e2eMeta: {
    fontSize: 11,
    ...fontStyles.body,
    color: colors.ink3,
    textAlign: 'left',
  },
});
