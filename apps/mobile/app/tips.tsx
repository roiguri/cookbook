import React, { useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  getTipsForPlatform,
  groupTipsByVersion,
  type CookbookTip,
  type TipTone,
} from '@cookbook/core/cookbook-tips';
import { colors, fontStyles, radii, spacing, statusColors } from '@/theme';
import { Badge, Button, Card, ModalSheet } from '@/components/ui';
import { useOnboarding } from '@/context/OnboardingContext';
import { TipGuideView } from '@/components/tips/TipGuideView';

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

export default function CookbookTipsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { replayOnboarding } = useOnboarding();
  const [activeTip, setActiveTip] = useState<CookbookTip | null>(null);

  const runtimePlatform = Platform.OS === 'ios' ? 'ios' : 'android';
  const { releases, evergreen } = useMemo(
    () => groupTipsByVersion(getTipsForPlatform(runtimePlatform)),
    [runtimePlatform],
  );

  const renderTipRow = (tip: CookbookTip, isLast: boolean) => {
    const accent = toneColors(tip.tone);
    return (
      <Pressable
        key={tip.id}
        testID={`tips-row-${tip.id}`}
        onPress={() => setActiveTip(tip)}
        style={({ pressed }) => [
          styles.row,
          !isLast && styles.rowDivider,
          pressed && styles.rowPressed,
        ]}
      >
        <View style={[styles.rowIcon, { backgroundColor: accent.bg }]}>
          <Ionicons name={tip.icon as any} size={20} color={accent.fg} />
        </View>
        <View style={styles.rowText}>
          <Text style={styles.rowTitle} numberOfLines={1}>
            {tip.title}
          </Text>
          <Text style={styles.rowSummary} numberOfLines={2}>
            {tip.summary}
          </Text>
        </View>
        <Ionicons name="chevron-back" size={18} color={colors.ink4} />
      </Pressable>
    );
  };

  return (
    <View testID="tips-screen" style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Pressable
          testID="tips-back-btn"
          accessibilityLabel="חזרה"
          onPress={() => router.back()}
          style={({ pressed }) => [styles.backBtn, pressed && styles.backBtnPressed]}
        >
          <Ionicons name="arrow-forward" size={22} color={colors.ink} />
        </Pressable>
        <View style={styles.topBarText}>
          <Text style={styles.heading}>טיפים ומדריכים</Text>
          <Text style={styles.subheading}>מה חדש באפליקציה וכל הפיצ׳רים ששווה להכיר</Text>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, spacing.xl) + spacing.lg },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Versioned "What's New" sections (newest first) */}
        {releases.map((release, relIdx) => (
          <View key={release.version} style={styles.section}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionHeading}>חדש בגרסה {release.version}</Text>
              {relIdx === 0 ? <Badge label="חדש" tone="primary" /> : null}
            </View>
            <Card style={styles.groupCard} elevated={false}>
              {release.tips.map((tip, idx) => renderTipRow(tip, idx === release.tips.length - 1))}
            </Card>
          </View>
        ))}

        {/* Evergreen Tips */}
        {evergreen.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionHeading}>פיצ׳רים וטיפים שימושיים</Text>
            <Card style={styles.groupCard} elevated={false}>
              {evergreen.map((tip, idx) => renderTipRow(tip, idx === evergreen.length - 1))}
            </Card>
          </View>
        ) : null}

        {/* Onboarding Tour Tie-In */}
        <Card style={styles.tourCard} elevated={false}>
          <View style={styles.tourHeader}>
            <View style={styles.tourIcon}>
              <Ionicons name="sparkles-outline" size={20} color={colors.primaryDark} />
            </View>
            <View style={styles.tourText}>
              <Text style={styles.tourTitle}>סיור היכרות מהיר</Text>
              <Text style={styles.tourSubtitle}>
                צפו שוב במסכי הפתיחה והיכרות עם הפיצ׳רים המרכזיים של האפליקציה.
              </Text>
            </View>
          </View>
          <Button
            testID="tips-onboarding-replay-btn"
            label="הפעלת סיור ההיכרות"
            variant="secondary"
            onPress={replayOnboarding}
          />
        </Card>
      </ScrollView>

      <ModalSheet
        visible={Boolean(activeTip)}
        onClose={() => setActiveTip(null)}
        testID="tips-guide-modal"
      >
        {activeTip ? <TipGuideView tip={activeTip} onDismiss={() => setActiveTip(null)} /> : null}
      </ModalSheet>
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
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
    backgroundColor: colors.surface0,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backBtnPressed: {
    backgroundColor: colors.surface2,
  },
  topBarText: {
    flex: 1,
    gap: 2,
  },
  heading: {
    fontSize: 20,
    ...fontStyles.heading,
    color: colors.ink,
    textAlign: 'left',
  },
  subheading: {
    fontSize: 13,
    ...fontStyles.body,
    color: colors.ink3,
    textAlign: 'left',
  },
  scroll: {
    flex: 1,
  },
  content: {
    padding: spacing.md,
    gap: spacing.lg,
  },
  section: {
    gap: spacing.xs,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.xs,
  },
  sectionHeading: {
    fontSize: 13,
    ...fontStyles.bodyBold,
    color: colors.ink3,
    textAlign: 'left',
    paddingHorizontal: spacing.xs,
  },
  groupCard: {
    padding: 0,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
  },
  rowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  rowPressed: {
    backgroundColor: colors.surface2,
  },
  rowIcon: {
    width: 40,
    height: 40,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    fontSize: 15,
    ...fontStyles.bodyBold,
    color: colors.ink,
    textAlign: 'left',
  },
  rowSummary: {
    fontSize: 13,
    lineHeight: 18,
    ...fontStyles.body,
    color: colors.ink3,
    textAlign: 'left',
  },
  tourCard: {
    padding: spacing.md,
    gap: spacing.md,
  },
  tourHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  tourIcon: {
    width: 40,
    height: 40,
    borderRadius: radii.pill,
    backgroundColor: statusColors.approvedBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tourText: {
    flex: 1,
    gap: 2,
  },
  tourTitle: {
    fontSize: 15,
    ...fontStyles.bodyBold,
    color: colors.ink,
    textAlign: 'left',
  },
  tourSubtitle: {
    fontSize: 13,
    lineHeight: 18,
    ...fontStyles.body,
    color: colors.ink3,
    textAlign: 'left',
  },
});
