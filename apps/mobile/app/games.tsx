import React, { useCallback, useEffect, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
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

  const handleCloseGame = useCallback(() => {
    setSelectedGame(null);
    refreshProgress();
  }, [refreshProgress]);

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
        <View style={styles.hero}>
          <Text style={styles.heroTitle}>פינת המשחקים</Text>
          <Text style={styles.heroSubtitle}>מצאת את האיסטר אג. הנה הפסקה קטנה.</Text>
        </View>

        <View testID="games-grid" style={styles.grid}>
          {GAMES_CATALOG.map((game) => {
            const isLandscape = game.preferredOrientation === 'landscape';
            const orientationHint = getOrientationHintHebrew(game.preferredOrientation);
            const stars = getStarsForGame(progress, game.key);
            const best = getBestSummaryForGame(progress, game.key);
            const bestLabel =
              best.endlessScore !== null
                ? `אינסופי: ${best.endlessScore}`
                : best.bestTimeMs !== null
                  ? `שיא: ${formatBestTimeMs(best.bestTimeMs)}`
                  : best.bestScore !== null
                    ? `שיא: ${best.bestScore}`
                    : null;

            return (
              <PressableScale
                key={game.key}
                testID={`game-tile-${game.key}`}
                variant="card"
                onPress={() => setSelectedGame(game.key)}
                accessibilityRole="button"
                accessibilityLabel={`${game.name} — ${game.description}`}
                style={[styles.tile, shadows.level1]}
              >
                {isLandscape ? (
                  <View style={styles.orientationChipLandscape} pointerEvents="none">
                    <Ionicons name="phone-landscape-outline" size={11} color={colors.primaryDark} />
                    <Text style={styles.orientationChipTextLandscape} maxFontSizeMultiplier={1.2}>
                      {orientationHint}
                    </Text>
                  </View>
                ) : null}

                <View style={styles.tileIconWrap}>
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
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: spacing.md,
  },
  tile: {
    width: '48%',
    minHeight: 184,
    backgroundColor: colors.surface1,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.hairline,
    paddingTop: 28,
    paddingBottom: spacing.lg,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    position: 'relative',
  },
  tileIconWrap: {
    width: 64,
    height: 64,
    borderRadius: radii.pill,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  tileImage: {
    width: 52,
    height: 52,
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
    lineHeight: 18,
    minHeight: 36,
  },
  orientationChipLandscape: {
    position: 'absolute',
    top: 8,
    end: 8,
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
