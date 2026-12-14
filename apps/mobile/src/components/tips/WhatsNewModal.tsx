import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import type { CookbookTip, TipTone } from '@cookbook/core/cookbook-tips';
import { colors, fontStyles, radii, spacing, statusColors } from '@/theme';
import { Button, ModalSheet } from '@/components/ui';
import { useWhatsNew } from '@/context/WhatsNewContext';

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
 * Standard `ModalSheet` "What's New" popup shown once after an app upgrade
 * (and re-openable from the "מה חדש" hero card in `טיפים ומדריכים`).
 * Tapping any feature closes the sheet and opens the full-screen Feature Guide pager.
 */
export function WhatsNewModal() {
  const router = useRouter();
  const { visible, tips, dismissWhatsNew } = useWhatsNew();

  if (!visible || tips.length === 0) return null;

  const handleClose = () => {
    void dismissWhatsNew();
  };

  const handleOpenTip = async (tip: CookbookTip) => {
    await dismissWhatsNew();
    router.push({ pathname: '/tip-guide', params: { tipId: tip.id, scope: 'new' } });
  };

  const handleOpenAllTips = async () => {
    await dismissWhatsNew();
    router.push('/tips');
  };

  return (
    <ModalSheet
      visible={visible}
      onClose={handleClose}
      title="מה חדש בספר המתכונים"
      subtitle="לחצו על כל פיצ׳ר כדי לראות איך משתמשים"
      testID="whats-new-modal"
    >
      <View style={styles.listContainer}>
        <View style={styles.cardsList}>
          {tips.map((tip) => {
            const accent = toneColors(tip.tone);
            return (
              <Pressable
                key={tip.id}
                testID={`whats-new-row-${tip.id}`}
                onPress={() => void handleOpenTip(tip)}
                style={({ pressed }) => [styles.itemCard, pressed && styles.itemPressed]}
              >
                <View style={[styles.rowIcon, { backgroundColor: accent.bg }]}>
                  <Ionicons name={tip.icon as any} size={20} color={accent.fg} />
                </View>
                <View style={styles.rowText}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {tip.title}
                  </Text>
                  <Text style={styles.rowTeaser} numberOfLines={2}>
                    {tip.teaser}
                  </Text>
                </View>
                <Ionicons name="chevron-back" size={18} color={colors.ink4} />
              </Pressable>
            );
          })}
        </View>

        <Button
          testID="whats-new-dismiss-btn"
          label="מעולה, נמשיך"
          variant="primary"
          onPress={handleClose}
        />

        <Pressable
          testID="whats-new-all-tips-btn"
          onPress={() => void handleOpenAllTips()}
          style={({ pressed }) => [styles.allTipsLink, pressed && styles.allTipsPressed]}
        >
          <Text style={styles.allTipsText}>לכל הטיפים והמדריכים</Text>
        </Pressable>
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  listContainer: {
    gap: spacing.md,
    paddingBottom: spacing.xs,
  },
  cardsList: {
    gap: spacing.sm,
  },
  itemCard: {
    backgroundColor: colors.surface1,
    borderRadius: radii.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
  },
  itemPressed: {
    opacity: 0.85,
  },
  rowIcon: {
    width: 42,
    height: 42,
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
  rowTeaser: {
    fontSize: 13,
    lineHeight: 18,
    ...fontStyles.body,
    color: colors.ink3,
    textAlign: 'left',
  },
  allTipsLink: {
    alignSelf: 'center',
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  allTipsPressed: {
    opacity: 0.6,
  },
  allTipsText: {
    fontSize: 14,
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
  },
});
