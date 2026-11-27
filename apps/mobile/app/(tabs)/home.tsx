import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { I18nManager, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { CATEGORY_IDS, CATEGORY_MAP, STAGE } from '@cookbook/core/recipe-model';
import { colors, fontFamilies, radii, shadows, spacing, statusColors, typeScale } from '@/theme';
import { Badge, Card, ConfirmDialog, PressableScale, useToast } from '@/components/ui';
import { RecipeStrip } from '@/components/browse';
import { getCategoryImage } from '@/utils/category-images';
import { APP_VARIANT, IS_DTU_MODE, checkDtuConnection } from '@/services/dtu-health-service';
import { getE2eTelemetrySummary, subscribeTelemetry } from '@/services/logger';
import { RecipeService, type RecipeDoc } from '@/services/recipes/recipe-service';
import { FavoritesService } from '@/services/users/favorites-service';
import { ActiveMealService } from '@/services/meals/active-meal-service';
import { useNavBadges } from '@/context/NavBadgesContext';
import { useSession } from '@/context/SessionContext';

const FEATURED_LIMIT = 4;
const NEXT_STRIP_LIMIT = 4;

export default function HomeScreen() {
  const { user, profile, role, isAuthenticated, isApproved, isManager } = useSession();
  const { activeMealCount, pendingReviewCount, refreshManagerCounts } = useNavBadges();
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

  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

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

  const loadNext = useCallback(async () => {
    if (!isAuthenticated || !isApproved || !user?.uid) {
      setNextRecipes([]);
      setLoadingNext(false);
      return;
    }
    setLoadingNext(true);
    try {
      const toTry = await RecipeService.listMine(user.uid, { stage: STAGE.TO_TRY });
      setNextRecipes(toTry);
    } catch {
      setNextRecipes([]);
    } finally {
      setLoadingNext(false);
    }
  }, [isAuthenticated, isApproved, user?.uid]);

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
    void loadFeatured();
  }, [loadFeatured]);

  useEffect(() => {
    void loadNext();
    void loadFavorites();
  }, [loadNext, loadFavorites]);

  // Refresh personal strips, favorites, & manager queue badges when returning to Home
  useFocusEffect(
    useCallback(() => {
      void loadFeatured();
      if (isAuthenticated && user?.uid) {
        void loadFavorites();
        if (isApproved) {
          void loadNext();
        }
        if (isManager) {
          void refreshManagerCounts();
        }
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
        loadNext(),
        loadFavorites(),
        isManager ? refreshManagerCounts() : Promise.resolve(),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [loadFeatured, loadNext, loadFavorites, isManager, refreshManagerCounts]);

  const handleToggleFavorite = useCallback(
    async (recipe: RecipeDoc) => {
      if (!isAuthenticated || !user?.uid) {
        setLoginPromptVisible(true);
        return;
      }
      try {
        await FavoritesService.toggleFavorite(user.uid, recipe.id, favoriteIds);
      } catch {
        showToast('לא ניתן לעדכן מועדפים כרגע. נסה שוב.', 'error');
      }
    },
    [isAuthenticated, user?.uid, favoriteIds, showToast],
  );

  const handleAddToMeal = useCallback(
    async (recipe: RecipeDoc) => {
      if (!isAuthenticated || !user?.uid) {
        setLoginPromptVisible(true);
        return;
      }
      try {
        const res = await ActiveMealService.addToMeal(user.uid, recipe.id);
        if (res.success) {
          showToast('המתכון נוסף לארוחה שלך בהצלחה', 'success');
        } else if (res.reason === 'duplicate') {
          showToast('המתכון כבר נמצא בארוחה שלך', 'info');
        } else {
          showToast('שגיאה בהוספת המתכון לארוחה', 'error');
        }
      } catch {
        showToast('שגיאה בהוספת המתכון לארוחה', 'error');
      }
    },
    [isAuthenticated, user?.uid, showToast],
  );

  const rtlLabel = I18nManager.isRTL ? 'RTL: פעיל' : 'RTL: כבוי';
  const showNextAllLink = nextRecipes.length > 2;
  const showNextAddTile = !loadingNext && nextRecipes.length < NEXT_STRIP_LIMIT;
  const firstName = (profile?.fullName || '').trim().split(/\s+/)[0] || '';

  return (
    <>
      <ScrollView
        testID="home-screen"
        style={styles.screen}
        contentContainerStyle={styles.content}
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
        {/* Warm Editorial Hero + Prominent Search Entry */}
        <Card testID="home-hero" style={styles.heroCard}>
          <View style={styles.heroKickerRow}>
            <Ionicons name="sparkles-outline" size={14} color={colors.primaryDark} />
            <Text style={styles.heroKicker} maxFontSizeMultiplier={1.25}>
              המטבח המשפחתי
            </Text>
          </View>

          <Text testID="home-hero-title" style={styles.heroTitle}>
            {firstName ? `שלום ${firstName}, מה נבשל היום?` : 'מה נבשל היום?'}
          </Text>

          <Text style={styles.heroSubtitle}>המתכונים האהובים של המשפחה, תמיד בהישג יד במטבח.</Text>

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
            style={styles.heroSearchBar}
          >
            <Ionicons name="search-outline" size={18} color={colors.ink3} />
            <Text style={styles.heroSearchPlaceholder} numberOfLines={1}>
              חיפוש מתכונים, מרכיבים או תגיות...
            </Text>
          </PressableScale>
        </Card>

        {/* Contextual Manager Pending Queue Banner */}
        {isManager && pendingReviewCount > 0 ? (
          <PressableScale
            variant="card"
            testID="home-manager-pending-banner"
            accessibilityRole="button"
            accessibilityLabel="ממתינים לטיפול בממשק הניהול"
            onPress={() => router.push('/dashboard')}
            style={[styles.cueBanner, styles.managerBanner, shadows.level1]}
          >
            <View style={[styles.cueIconCircle, styles.managerIconCircle]}>
              <Ionicons name="shield-checkmark-outline" size={20} color={colors.secondary} />
            </View>
            <View style={styles.cueTextCol}>
              <Text style={styles.cueTitle} numberOfLines={1}>
                ממתינים לטיפול בממשק הניהול
              </Text>
              <Text style={styles.cueSubtitle} numberOfLines={1}>
                מתכונים או הצעות עריכה לאישור
              </Text>
            </View>
            <Badge label={String(pendingReviewCount)} tone="danger" />
            <Ionicons name="chevron-back" size={18} color={colors.ink3} />
          </PressableScale>
        ) : null}

        {/* Contextual Active Meal Banner */}
        {isAuthenticated && activeMealCount > 0 ? (
          <PressableScale
            variant="card"
            testID="home-active-meal-banner"
            accessibilityRole="button"
            accessibilityLabel="הארוחה שלך פעילה"
            onPress={() => router.push('/my-meal')}
            style={[styles.cueBanner, styles.mealBanner, shadows.level1]}
          >
            <View style={[styles.cueIconCircle, styles.mealIconCircle]}>
              <Ionicons name="restaurant-outline" size={20} color={colors.primaryDark} />
            </View>
            <View style={styles.cueTextCol}>
              <Text style={styles.cueTitle} numberOfLines={1}>
                הארוחה שלך פעילה
              </Text>
              <Text style={styles.cueSubtitle} numberOfLines={1}>
                {`${activeMealCount} מתכונים · לצפייה ורשימת מצרכים`}
              </Text>
            </View>
            <Ionicons name="chevron-back" size={18} color={colors.primaryDark} />
          </PressableScale>
        ) : null}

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

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.categoryScroll}
          >
            {CATEGORY_IDS.map((catId) => {
              const categoryImage = getCategoryImage(catId);
              return (
                <PressableScale
                  key={catId}
                  variant="card"
                  testID={`home-category-tile-${catId}`}
                  accessibilityRole="button"
                  accessibilityLabel={CATEGORY_MAP[catId] || catId}
                  onPress={() =>
                    router.push({
                      pathname: '/(tabs)/categories',
                      params: { category: catId },
                    })
                  }
                  style={[styles.categoryTile, shadows.level1]}
                >
                  <View style={styles.categoryImageWrap}>
                    {categoryImage ? (
                      <Image
                        source={categoryImage}
                        style={styles.categoryJarImage}
                        contentFit="cover"
                      />
                    ) : (
                      <Ionicons name="restaurant-outline" size={26} color={colors.ink3} />
                    )}
                  </View>
                  <Text
                    style={styles.categoryTileLabel}
                    numberOfLines={2}
                    maxFontSizeMultiplier={1.2}
                  >
                    {CATEGORY_MAP[catId] || catId}
                  </Text>
                </PressableScale>
              );
            })}
          </ScrollView>
        </View>

        {/* Personal "Next in the Kitchen" Strip (approved & manager only, placed above fold) */}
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
              recipes={nextRecipes.slice(0, NEXT_STRIP_LIMIT)}
              loading={loadingNext}
              compactIfNoImages
              hideStatuses={[STAGE.TO_TRY]}
              favoriteIds={favoriteSet}
              showFavorite
              showAddToMeal={isAuthenticated}
              onPressRecipe={(recipe) => router.push(`/recipe/${recipe.id}`)}
              onToggleFavorite={(recipe) => {
                void handleToggleFavorite(recipe);
              }}
              onAddToMeal={(recipe) => {
                void handleAddToMeal(recipe);
              }}
              afterSlotFullWidth={nextRecipes.length === 0}
              afterSlot={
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
                ) : null
              }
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
            onPressRecipe={(recipe) => router.push(`/recipe/${recipe.id}`)}
            onToggleFavorite={(recipe) => {
              void handleToggleFavorite(recipe);
            }}
            onAddToMeal={(recipe) => {
              void handleAddToMeal(recipe);
            }}
          />
        </View>

        {/* Grandma's Cookbook Heirloom Card (approved & manager) */}
        {isAuthenticated && isApproved ? (
          <PressableScale
            variant="card"
            testID="home-grandma-card"
            accessibilityRole="button"
            accessibilityLabel="המטעמים של סבתא"
            onPress={() => router.push('/grandmas-cooking')}
            style={[styles.cueBanner, styles.grandmaCard, shadows.level1]}
          >
            <View style={[styles.cueIconCircle, styles.grandmaIconCircle]}>
              <Ionicons name="book-outline" size={20} color={colors.primaryDark} />
            </View>
            <View style={styles.cueTextCol}>
              <Text style={styles.cueTitle} numberOfLines={1}>
                המטעמים של סבתא
              </Text>
              <Text style={styles.cueSubtitle} numberOfLines={2}>
                דפדוף בספר המתכונים המשפחתי הסרוק
              </Text>
            </View>
            <Ionicons name="chevron-back" size={18} color={colors.ink3} />
          </PressableScale>
        ) : null}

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
    </>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.surface0,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.xl,
    paddingBottom: spacing['2xl'],
  },
  heroCard: {
    backgroundColor: colors.surface1,
    borderColor: colors.hairlineStrong,
    gap: spacing.sm,
  },
  heroKickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  heroKicker: {
    fontSize: 12,
    fontFamily: fontFamilies.bodyBold,
    color: colors.primaryDark,
    includeFontPadding: false,
  },
  heroTitle: {
    fontSize: typeScale.step3,
    fontFamily: fontFamilies.heading,
    color: colors.ink,
    textAlign: 'left',
  },
  cueBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: radii.lg,
    borderWidth: 1,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  managerBanner: {
    backgroundColor: statusColors.rejectedBg,
    borderColor: colors.secondaryLight,
  },
  mealBanner: {
    backgroundColor: statusColors.approvedBg,
    borderColor: colors.primary,
  },
  grandmaCard: {
    backgroundColor: colors.surface1,
    borderColor: colors.hairlineStrong,
  },
  cueIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  managerIconCircle: {
    backgroundColor: colors.surface1,
  },
  mealIconCircle: {
    backgroundColor: colors.surface1,
  },
  grandmaIconCircle: {
    backgroundColor: colors.surface2,
  },
  cueTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  cueTitle: {
    fontSize: typeScale.step0,
    fontFamily: fontFamilies.bodyBold,
    color: colors.ink,
    textAlign: 'left',
    includeFontPadding: false,
  },
  cueSubtitle: {
    fontSize: 12.5,
    fontFamily: fontFamilies.body,
    color: colors.ink2,
    textAlign: 'left',
    lineHeight: 18,
  },
  heroSubtitle: {
    fontSize: typeScale.step0,
    fontFamily: fontFamilies.body,
    color: colors.ink2,
    lineHeight: 22,
    textAlign: 'left',
  },
  heroSearchBar: {
    marginTop: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface2,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    paddingVertical: 12,
    paddingHorizontal: spacing.lg,
  },
  heroSearchPlaceholder: {
    flex: 1,
    fontSize: typeScale.step0,
    fontFamily: fontFamilies.body,
    color: colors.ink3,
    textAlign: 'left',
    includeFontPadding: false,
  },
  section: {
    gap: spacing.md,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  sectionTitle: {
    fontSize: typeScale.step2,
    fontFamily: fontFamilies.heading,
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
    fontFamily: fontFamilies.bodyBold,
    color: colors.primaryDark,
    includeFontPadding: false,
  },
  categoryScroll: {
    gap: spacing.sm,
    paddingVertical: 2,
    paddingEnd: spacing.xs,
  },
  categoryTile: {
    width: 100,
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
    width: 84,
    height: 84,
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
    fontFamily: fontFamilies.bodyMedium,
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
    fontFamily: fontFamilies.heading,
    color: colors.primaryDark,
    textAlign: 'center',
  },
  addTileText: {
    fontSize: 12.5,
    fontFamily: fontFamilies.body,
    color: colors.ink3,
    textAlign: 'center',
    lineHeight: 18,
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
    fontFamily: fontFamilies.bodyMedium,
    color: colors.ink2,
    flex: 1,
    textAlign: 'left',
  },
  e2eMeta: {
    fontSize: 11,
    fontFamily: fontFamilies.body,
    color: colors.ink3,
    textAlign: 'left',
  },
});
