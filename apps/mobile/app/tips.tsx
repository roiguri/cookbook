import React, { useMemo } from 'react';
import { Image, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getTipsForPlatform } from '@cookbook/core/cookbook-tips';
import { colors, fontStyles, radii, shadows, spacing, statusColors } from '@/theme';
import { useWhatsNew } from '@/context/WhatsNewContext';
import { useSession } from '@/context/SessionContext';

const WHATS_NEW_HERO = require('../assets/onboarding/whats_new_hero.jpg');

/**
 * Cookbook "טיפים ומדריכים" Hub:
 * - Full-bleed editorial Hero card for "מה חדש" (opens the standard What's New ModalSheet)
 * - Consistent sage-and-parchment double-inset Cookbook cards with flush corner ribbon (Option B)
 *   for unseen new features and clean calm state once seen.
 */
export default function CookbookTipsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { openWhatsNewPreview, seenTipIds } = useWhatsNew();
  const { role } = useSession();

  const runtimePlatform = Platform.OS === 'ios' ? 'ios' : 'android';
  const allTips = useMemo(
    () => getTipsForPlatform(runtimePlatform, { role }),
    [runtimePlatform, role],
  );
  const newTips = useMemo(() => allTips.filter((t) => Boolean(t.version)), [allTips]);
  const unseenNewCount = useMemo(
    () => newTips.filter((t) => !seenTipIds.has(t.id)).length,
    [newTips, seenTipIds],
  );
  const heroSubtitle = useMemo(() => newTips.map((t) => t.title).join(' · '), [newTips]);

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
        {/* Upgraded Editorial Hero Card: "מה חדש" */}
        {newTips.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionHeading}>חדש באפליקציה</Text>
            <Pressable
              testID="tips-whats-new-hero"
              onPress={() => openWhatsNewPreview(newTips)}
              style={({ pressed }) => [
                styles.heroCard,
                shadows.level2,
                pressed && styles.cardPressed,
              ]}
            >
              <View style={styles.heroArtWrap}>
                <Image source={WHATS_NEW_HERO} style={styles.heroArt} resizeMode="cover" />
                <View style={[styles.heroPill, unseenNewCount === 0 && styles.heroPillSeen]}>
                  <Text
                    style={[styles.heroPillText, unseenNewCount === 0 && styles.heroPillTextSeen]}
                  >
                    {unseenNewCount > 0 ? `${unseenNewCount} חדשים` : '✓ הכול נקרא'}
                  </Text>
                </View>
                {/* Soft bottom fade into white footer */}
                <View style={styles.heroFadeBottom} />
              </View>
              <View style={styles.heroTextRow}>
                <View style={styles.heroTextCol}>
                  <Text style={styles.heroTitle}>מה חדש</Text>
                  <Text style={styles.heroSubtitle} numberOfLines={2}>
                    {heroSubtitle}
                  </Text>
                </View>
                <View style={styles.heroGoCircle}>
                  <Ionicons name="chevron-back" size={18} color={colors.primaryDark} />
                </View>
              </View>
            </Pressable>
          </View>
        ) : null}

        {/* Consistent Sage/Parchment Double-Inset Recipe Cards */}
        <View style={styles.section}>
          <Text style={styles.sectionHeading}>פיצ׳רים ששווה להכיר</Text>
          <View style={styles.tileGrid}>
            {allTips.map((tip) => {
              const isUnseenNew = Boolean(tip.version) && !seenTipIds.has(tip.id);
              return (
                <Pressable
                  key={tip.id}
                  testID={`tips-tile-${tip.id}`}
                  onPress={() =>
                    router.push({ pathname: '/tip-guide', params: { tipId: tip.id, scope: 'all' } })
                  }
                  style={({ pressed }) => [
                    styles.tileOuter,
                    isUnseenNew && styles.tileOuterUnseen,
                    shadows.level1,
                    pressed && styles.cardPressed,
                  ]}
                >
                  <View style={[styles.tileInner, isUnseenNew && styles.tileInnerUnseen]}>
                    {/* Option B: Flush corner ribbon for unseen new tips */}
                    {isUnseenNew ? (
                      <View testID={`tips-new-ribbon-${tip.id}`} style={styles.cornerRibbon}>
                        <Text style={styles.cornerRibbonText}>חדש</Text>
                      </View>
                    ) : null}

                    <View style={styles.tileMedallion}>
                      <Ionicons name={tip.icon as any} size={22} color={colors.primaryDark} />
                    </View>

                    <Text style={styles.tileTitle} numberOfLines={2}>
                      {tip.title}
                    </Text>
                  </View>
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
    borderWidth: 1.5,
    borderColor: colors.primaryBright,
    overflow: 'hidden',
  },
  cardPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.985 }],
  },
  heroArtWrap: {
    height: 174,
    backgroundColor: colors.surface2,
    position: 'relative',
  },
  heroArt: {
    width: '100%',
    height: '100%',
  },
  heroFadeBottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 18,
    backgroundColor: statusColors.whiteAlpha85,
  },
  heroPill: {
    position: 'absolute',
    top: spacing.md,
    end: spacing.md,
    backgroundColor: colors.primaryDark,
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  heroPillSeen: {
    backgroundColor: colors.surface2,
  },
  heroPillText: {
    fontSize: 11,
    ...fontStyles.bodyBold,
    color: colors.surface1,
  },
  heroPillTextSeen: {
    color: colors.ink3,
  },
  heroTextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.lg,
    backgroundColor: colors.surface1,
  },
  heroTextCol: {
    flex: 1,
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
  heroGoCircle: {
    width: 34,
    height: 34,
    borderRadius: radii.pill,
    backgroundColor: statusColors.approvedBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: spacing.md,
  },
  tileOuter: {
    width: '48%',
    backgroundColor: colors.surface1,
    borderRadius: radii.xl,
    padding: 4,
    borderWidth: 1,
    borderColor: colors.hairline,
    overflow: 'hidden',
  },
  tileOuterUnseen: {
    borderColor: colors.primary,
  },
  tileInner: {
    flex: 1,
    justifyContent: 'space-between',
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: statusColors.approvedBg,
    backgroundColor: colors.surface1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.lg,
    gap: spacing.md,
    overflow: 'hidden',
    position: 'relative',
  },
  tileInnerUnseen: {
    borderColor: colors.primaryBright,
  },
  cornerRibbon: {
    position: 'absolute',
    top: 0,
    end: 0,
    backgroundColor: colors.primaryDark,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderBottomStartRadius: radii.md,
  },
  cornerRibbonText: {
    fontSize: 10,
    ...fontStyles.bodyBold,
    color: colors.surface1,
  },
  tileMedallion: {
    width: 46,
    height: 46,
    borderRadius: radii.pill,
    backgroundColor: statusColors.approvedBg,
    borderWidth: 1.5,
    borderColor: colors.primaryBright,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileTitle: {
    fontSize: 15,
    lineHeight: 20,
    ...fontStyles.bodyBold,
    color: colors.ink,
    textAlign: 'left',
  },
});
