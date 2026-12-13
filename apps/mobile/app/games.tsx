import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontStyles, radii, shadows, spacing, statusColors, typeScale } from '@/theme';
import { PressableScale, StackHeader } from '@/components/ui';
import {
  GAMES_CATALOG,
  GameHostModal,
  type GameKey,
  type GameProgressSnapshot,
  createEmptyProgressSnapshot,
  getBestSummaryForGame,
  getOrientationHintHebrew,
  getStarsForGame,
  loadGameProgress,
} from '@/games-host';

function formatBestTimeMs(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60)
    .toString()
    .padStart(2, '0');
  const secs = (totalSec % 60).toString().padStart(2, '0');
  return `${mins}:${secs}`;
}

export default function GamesScreen() {
  const insets = useSafeAreaInsets();
  const [selectedGame, setSelectedGame] = useState<GameKey | null>(null);
  const [progress, setProgress] = useState<GameProgressSnapshot>(createEmptyProgressSnapshot);

  // Staggered entrance animations for hero + 8 game cards
  const heroAnim = useRef(new Animated.Value(0)).current;
  const tileAnims = useRef(GAMES_CATALOG.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    const heroSpring = Animated.spring(heroAnim, {
      toValue: 1,
      friction: 8,
      tension: 60,
      useNativeDriver: true,
    });
    const tileSprings = tileAnims.map((anim, i) =>
      Animated.sequence([
        Animated.delay(70 + i * 55),
        Animated.spring(anim, {
          toValue: 1,
          friction: 7,
          tension: 65,
          useNativeDriver: true,
        }),
      ]),
    );
    Animated.parallel([heroSpring, ...tileSprings]).start();
  }, [heroAnim, tileAnims]);

  const refreshProgress = useCallback(() => {
    void loadGameProgress().then(setProgress);
  }, []);

  useEffect(() => {
    refreshProgress();
  }, [refreshProgress]);

  const handleExit = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/home');
    }
  }, []);

  const handleOpenGame = useCallback((gameKey: GameKey) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelectedGame(gameKey);
  }, []);

  const handleCloseGame = useCallback(() => {
    setSelectedGame(null);
    refreshProgress();
  }, [refreshProgress]);

  const heroAnimatedStyle = {
    opacity: heroAnim,
    transform: [
      {
        translateY: heroAnim.interpolate({
          inputRange: [0, 1],
          outputRange: [-14, 0],
        }),
      },
      {
        scale: heroAnim.interpolate({
          inputRange: [0, 1],
          outputRange: [0.95, 1],
        }),
      },
    ],
  };

  const totalStars = GAMES_CATALOG.reduce((sum, g) => sum + getStarsForGame(progress, g.key), 0);
  const maxTotalStars = GAMES_CATALOG.length * 3;
  const masteryPct = maxTotalStars > 0 ? Math.min(100, (totalStars / maxTotalStars) * 100) : 0;

  return (
    <View testID="games-screen" style={styles.screen}>
      <StackHeader title="" onBack={handleExit} />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, spacing.xl) + spacing.lg },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View style={[styles.hero, heroAnimatedStyle]}>
          <Text style={styles.heroTitle}>פינת המשחקים</Text>
          <Text style={styles.heroSubtitle}>מצאת את האיסטר אג. הנה הפסקה קטנה.</Text>
          <View
            testID="games-mastery-pill"
            style={[styles.masteryPill, shadows.level1]}
            accessibilityLabel={`סך הכל ${totalStars} מתוך ${maxTotalStars} כוכבים`}
          >
            <Ionicons name="star" size={14} color={colors.caution} />
            <Text style={styles.masteryText}>
              {totalStars} / {maxTotalStars}
            </Text>
            <View style={styles.masteryTrack}>
              <View style={[styles.masteryFill, { width: `${masteryPct}%` }]} />
            </View>
          </View>
        </Animated.View>

        <View testID="games-grid" style={styles.grid}>
          {GAMES_CATALOG.map((game, index) => {
            const isLandscape = game.preferredOrientation === 'landscape';
            const orientationHint = getOrientationHintHebrew(game.preferredOrientation);
            const stars = getStarsForGame(progress, game.key);
            const isMastered = stars >= 3;
            const best = getBestSummaryForGame(progress, game.key);
            const bestLabel =
              best.endlessScore !== null
                ? `אינסופי: ${best.endlessScore}`
                : best.bestTimeMs !== null
                  ? `שיא: ${formatBestTimeMs(best.bestTimeMs)}`
                  : best.bestScore !== null
                    ? `שיא: ${best.bestScore}`
                    : null;

            const anim = tileAnims[index];
            const tileAnimStyle = {
              opacity: anim,
              transform: [
                {
                  translateY: anim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [22, 0],
                  }),
                },
                {
                  scale: anim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0.92, 1],
                  }),
                },
              ],
            };

            return (
              <Animated.View key={game.key} style={[styles.tileSlot, tileAnimStyle]}>
                <PressableScale
                  testID={`game-tile-${game.key}`}
                  variant="card"
                  onPress={() => handleOpenGame(game.key)}
                  accessibilityRole="button"
                  accessibilityLabel={`${game.name} — ${game.description}`}
                  style={[styles.tile, shadows.level2, isMastered ? styles.tileMastered : null]}
                >
                  {/* Artisan recipe-card inner double frame */}
                  <View
                    style={[
                      styles.tileInnerFrame,
                      isMastered ? styles.tileInnerFrameMastered : null,
                    ]}
                    pointerEvents="none"
                  />

                  <View
                    style={[styles.tileAccentBar, isMastered ? styles.tileAccentBarMastered : null]}
                    pointerEvents="none"
                  />

                  {isLandscape ? (
                    <View style={styles.orientationChipLandscape} pointerEvents="none">
                      <Ionicons
                        name="phone-landscape-outline"
                        size={11}
                        color={colors.primaryDark}
                      />
                      <Text style={styles.orientationChipTextLandscape} maxFontSizeMultiplier={1.2}>
                        {orientationHint}
                      </Text>
                    </View>
                  ) : null}

                  <View
                    style={[styles.tileIconWrap, isMastered ? styles.tileIconWrapMastered : null]}
                  >
                    {game.tileImage ? (
                      <Image
                        source={game.tileImage}
                        style={styles.tileImage}
                        resizeMode="contain"
                        accessibilityIgnoresInvertColors
                      />
                    ) : (
                      <Text style={styles.tileIcon} allowFontScaling={false}>
                        {game.icon}
                      </Text>
                    )}
                  </View>

                  <Text style={styles.tileName} numberOfLines={1}>
                    {game.name}
                  </Text>

                  <Text style={styles.tileDesc} numberOfLines={2}>
                    {game.description}
                  </Text>

                  <View style={styles.tileDivider} pointerEvents="none" />

                  <View style={styles.tileMetaRow}>
                    <View style={styles.starsRow} accessibilityLabel={`${stars} מתוך 3 כוכבים`}>
                      {[0, 1, 2].map((idx) => (
                        <Ionicons
                          key={idx}
                          name={idx < stars ? 'star' : 'star-outline'}
                          size={13}
                          color={idx < stars ? colors.caution : colors.ink4}
                        />
                      ))}
                    </View>
                    {bestLabel ? (
                      <View style={styles.bestChip}>
                        <Text style={styles.bestChipText} maxFontSizeMultiplier={1.15}>
                          {bestLabel}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </PressableScale>
              </Animated.View>
            );
          })}
        </View>
      </ScrollView>

      <GameHostModal
        visible={selectedGame !== null}
        gameKey={selectedGame}
        mode="arcade"
        closeLabel="חזרה למשחקים"
        onClose={handleCloseGame}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.surface0,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    gap: spacing.lg,
  },
  hero: {
    alignItems: 'center',
    gap: spacing.xs,
  },
  heroTitle: {
    fontSize: 38,
    lineHeight: 42,
    ...fontStyles.display,
    color: colors.ink,
    textAlign: 'center',
    includeFontPadding: false,
  },
  heroSubtitle: {
    fontSize: typeScale.step0,
    ...fontStyles.body,
    color: colors.ink3,
    textAlign: 'center',
  },
  masteryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: radii.pill,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
  },
  masteryText: {
    fontSize: typeScale.stepMinus1,
    ...fontStyles.bodyBold,
    color: colors.ink,
    includeFontPadding: false,
  },
  masteryTrack: {
    width: 82,
    height: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.surface2,
    overflow: 'hidden',
  },
  masteryFill: {
    height: '100%',
    borderRadius: radii.pill,
    backgroundColor: colors.caution,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: spacing.md,
  },
  tileSlot: {
    width: '48%',
  },
  tile: {
    width: '100%',
    minHeight: 204,
    backgroundColor: colors.surface1,
    borderRadius: radii.lg,
    borderWidth: 1.5,
    borderColor: colors.hairlineStrong,
    paddingTop: 18,
    paddingBottom: spacing.md,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    position: 'relative',
  },
  tileMastered: {
    borderColor: colors.caution,
  },
  tileInnerFrame: {
    position: 'absolute',
    top: 5,
    bottom: 5,
    left: 5,
    right: 5,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  tileInnerFrameMastered: {
    borderColor: colors.caution,
    opacity: 0.45,
  },
  tileAccentBar: {
    width: 26,
    height: 3,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    opacity: 0.45,
    marginBottom: 4,
  },
  tileAccentBarMastered: {
    backgroundColor: colors.caution,
    opacity: 0.85,
  },
  tileIconWrap: {
    width: 72,
    height: 72,
    borderRadius: radii.pill,
    backgroundColor: colors.surface2,
    borderWidth: 2,
    borderColor: colors.hairlineStrong,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    marginBottom: 2,
  },
  tileIconWrapMastered: {
    borderColor: colors.caution,
    backgroundColor: statusColors.pendingBg,
  },
  tileImage: {
    width: 58,
    height: 58,
  },
  tileIcon: {
    fontSize: 32,
    includeFontPadding: false,
  },
  tileName: {
    fontSize: typeScale.step1,
    ...fontStyles.bodyBold,
    color: colors.ink,
    textAlign: 'center',
    includeFontPadding: false,
  },
  tileDesc: {
    fontSize: typeScale.stepMinus1,
    ...fontStyles.body,
    color: colors.ink3,
    textAlign: 'center',
    lineHeight: 17,
    minHeight: 34,
  },
  tileDivider: {
    width: '68%',
    height: 1,
    backgroundColor: colors.hairline,
    marginVertical: 2,
  },
  orientationChipLandscape: {
    position: 'absolute',
    top: 10,
    end: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingVertical: 2,
    paddingHorizontal: 7,
    borderRadius: radii.pill,
    backgroundColor: statusColors.approvedBg,
  },
  orientationChipTextLandscape: {
    fontSize: 10,
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
    includeFontPadding: false,
  },
  tileMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 2,
  },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  bestChip: {
    backgroundColor: colors.surface2,
    borderRadius: radii.pill,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  bestChipText: {
    fontSize: 10,
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
    includeFontPadding: false,
  },
});
