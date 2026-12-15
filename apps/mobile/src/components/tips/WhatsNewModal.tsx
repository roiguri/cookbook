import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import type { CookbookTip } from '@cookbook/core/cookbook-tips';
import { colors, fontStyles, radii, spacing, statusColors } from '@/theme';
import { Button, ModalSheet } from '@/components/ui';
import { useWhatsNew } from '@/context/WhatsNewContext';

/**
 * Standard `ModalSheet` "What's New" popup shown once after an app upgrade
 * (and re-openable from the "מה חדש" hero card in `טיפים ומדריכים`).
 * Seen items appear softly grayed out; unread items stay crisp with no extra dots.
 * Tapping a feature opens `/tip-guide` with `fromWhatsNew=1` so Back returns here.
 */
export function WhatsNewModal() {
  const router = useRouter();
  const { visible, tips, seenTipIds, markTipSeen, dismissWhatsNew } = useWhatsNew();

  if (!visible || tips.length === 0) return null;

  const handleClose = () => {
    void dismissWhatsNew();
  };

  const handleOpenTip = async (tip: CookbookTip) => {
    markTipSeen(tip.id);
    await dismissWhatsNew();
    router.push({
      pathname: '/tip-guide',
      params: { tipId: tip.id, scope: 'new', fromWhatsNew: '1' },
    });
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
            const isSeen = seenTipIds.has(tip.id);
            return (
              <Pressable
                key={tip.id}
                testID={`whats-new-row-${tip.id}`}
                onPress={() => void handleOpenTip(tip)}
                style={({ pressed }) => [
                  styles.itemCard,
                  isSeen && styles.itemCardSeen,
                  pressed && styles.itemPressed,
                ]}
              >
                <View style={styles.rowIcon}>
                  <Ionicons name={tip.icon as any} size={20} color={colors.primaryDark} />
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
          label="לא עכשיו"
          variant="secondary"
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
    borderWidth: 1,
    borderColor: colors.hairline,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
  },
  itemCardSeen: {
    opacity: 0.62,
  },
  itemPressed: {
    opacity: 0.85,
  },
  rowIcon: {
    width: 42,
    height: 42,
    borderRadius: radii.pill,
    backgroundColor: statusColors.approvedBg,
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
