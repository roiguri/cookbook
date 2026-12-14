import React, { useMemo } from 'react';
import { Image, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getTipsForPlatform, type TipTone } from '@cookbook/core/cookbook-tips';
import { colors, fontStyles, radii, spacing, statusColors } from '@/theme';
import { useWhatsNew } from '@/context/WhatsNewContext';

const WHATS_NEW_HERO = require('../assets/onboarding/whats_new_hero.jpg');

function toneColors(tone: TipTone): { bg: string; fg: string } {
  switch (tone) {
    case 'primary':
      return { bg: statusColors.approvedBg, fg: statusColors.approvedText };
    case 'secondary':
      return { bg: statusColors.rejectedBg, fg: statusColors.rejectedText };
    case 'caution':
      return { bg: statusColors.pendingBg, fg: statusColors.pendingText };
    default:
      return { bg: statusColors.sharedBg, fg: statusColors.sharedText };
  }
}

/**
 * Pixel-Tips-style "טיפים ומדריכים" Hub:
 * - Wide watercolor Hero card for "מה חדש" (opens the standard What's New ModalSheet)
 * - Clean 2-column borderless tile grid for all features (tapping opens `/tip-guide`)
 */
export default function CookbookTipsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { openWhatsNewPreview } = useWhatsNew();

  const runtimePlatform = Platform.OS === 'ios' ? 'ios' : 'android';
  const allTips = useMemo(() => getTipsForPlatform(runtimePlatform), [runtimePlatform]);
  const newTips = useMemo(() => allTips.filter((t) => Boolean(t.version)), [allTips]);

  return (
    <View testID="tips-screen" style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Pressable
          testID="tips-back-btn"
          accessibilityLabel="חזרה"
          onPress={() => router.back()}
          style={({ pressed }) => [styles.circleBtn, pressed && styles.pressed]}
        >
          <Ionicons name="arrow-forward" size={20} color={colors.ink} />
        </Pressable>
        <Text style={styles.heading}>טיפים ומדריכים</Text>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, spacing.xl) + spacing.lg },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Featured Hero Card: "מה חדש" */}
        {newTips.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionHeading}>חדש באפליקציה</Text>
            <Pressable
              testID="tips-whats-new-hero"
              onPress={() => openWhatsNewPreview(newTips)}
              style={({ pressed }) => [styles.heroCard, pressed && styles.cardPressed]}
            >
              <View style={styles.heroArtWrap}>
                <Image source={WHATS_NEW_HERO} style={styles.heroArt} resizeMode="cover" />
                <View style={styles.heroBadge}>
                  <Ionicons name="sparkles" size={16} color={statusColors.pendingText} />
                </View>
              </View>
              <View style={styles.heroText}>
                <Text style={styles.heroTitle}>מה חדש</Text>
                <Text style={styles.heroSubtitle}>מצב בישול, וידג׳טים וייבוא חכם ברקע</Text>
              </View>
            </Pressable>
          </View>
        ) : null}

        {/* 2-Column Borderless Tile Grid */}
        <View style={styles.section}>
          <Text style={styles.sectionHeading}>פיצ׳רים ששווה להכיר</Text>
          <View style={styles.tileGrid}>
            {allTips.map((tip) => {
              const accent = toneColors(tip.tone);
              return (
                <Pressable
                  key={tip.id}
                  testID={`tips-tile-${tip.id}`}
                  onPress={() =>
                    router.push({ pathname: '/tip-guide', params: { tipId: tip.id, scope: 'all' } })
                  }
                  style={({ pressed }) => [styles.tile, pressed && styles.cardPressed]}
                >
                  <View style={styles.tileTop}>
                    <View style={[styles.tileIcon, { backgroundColor: accent.bg }]}>
                      <Ionicons name={tip.icon as any} size={22} color={accent.fg} />
                    </View>
                    {tip.version ? (
                      <View style={styles.newPill}>
                        <Text style={styles.newPillText}>חדש</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.tileTitle} numberOfLines={2}>
                    {tip.title}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.surface0,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  circleBtn: {
    width: 38,
    height: 38,
    borderRadius: radii.pill,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.72,
  },
  heading: {
    fontSize: 22,
    ...fontStyles.heading,
    color: colors.ink,
    textAlign: 'left',
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    gap: spacing.xl,
  },
  section: {
    gap: spacing.sm,
  },
  sectionHeading: {
    fontSize: 14,
    ...fontStyles.bodyBold,
    color: colors.ink3,
    textAlign: 'left',
    paddingHorizontal: 2,
  },
  heroCard: {
    backgroundColor: colors.surface1,
    borderRadius: radii.xl,
    overflow: 'hidden',
  },
  cardPressed: {
    opacity: 0.88,
    transform: [{ scale: 0.985 }],
  },
  heroArtWrap: {
    height: 150,
    backgroundColor: colors.surface0,
    position: 'relative',
  },
  heroArt: {
    width: '100%',
    height: '100%',
  },
  heroBadge: {
    position: 'absolute',
    bottom: spacing.sm,
    start: spacing.md,
    width: 34,
    height: 34,
    borderRadius: radii.pill,
    backgroundColor: statusColors.pendingBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroText: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: 2,
  },
  heroTitle: {
    fontSize: 19,
    ...fontStyles.heading,
    color: colors.ink,
    textAlign: 'left',
  },
  heroSubtitle: {
    fontSize: 13,
    ...fontStyles.body,
    color: colors.ink3,
    textAlign: 'left',
  },
  tileGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: spacing.md,
  },
  tile: {
    width: '48%',
    backgroundColor: colors.surface1,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.md,
  },
  tileTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  tileIcon: {
    width: 44,
    height: 44,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  newPill: {
    backgroundColor: statusColors.approvedBg,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radii.pill,
  },
  newPillText: {
    fontSize: 11,
    ...fontStyles.bodyBold,
    color: statusColors.approvedText,
  },
  tileTitle: {
    fontSize: 15,
    lineHeight: 20,
    ...fontStyles.bodyBold,
    color: colors.ink,
    textAlign: 'left',
  },
});
