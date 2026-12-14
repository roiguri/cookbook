import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import type { CookbookTip, TipTone } from '@cookbook/core/cookbook-tips';
import { colors, fontStyles, radii, spacing, statusColors } from '@/theme';
import { Badge, Button, ModalSheet } from '@/components/ui';
import { useWhatsNew } from '@/context/WhatsNewContext';
import { TipGuideView } from './TipGuideView';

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
 * Automatic "What's New" bottom sheet shown once after an app upgrade.
 * Displays all unseen features (newest version first); tapping any row opens
 * its Pixel-Tips-style guide inline with a thumb-reachable bottom bar.
 */
export function WhatsNewModal() {
  const router = useRouter();
  const { visible, tips, currentVersion, dismissWhatsNew } = useWhatsNew();
  const [selectedTip, setSelectedTip] = useState<CookbookTip | null>(null);

  useEffect(() => {
    if (!visible) setSelectedTip(null);
  }, [visible]);

  if (!visible || tips.length === 0) return null;

  const uniqueVersions = new Set(tips.map((t) => t.version).filter(Boolean));
  const showPerRowVersion = uniqueVersions.size > 1;

  const handleClose = () => {
    setSelectedTip(null);
    void dismissWhatsNew();
  };

  const handleOpenAllTips = async () => {
    setSelectedTip(null);
    await dismissWhatsNew();
    router.push('/tips');
  };

  return (
    <ModalSheet
      visible={visible}
      onClose={handleClose}
      title={selectedTip ? undefined : 'מה חדש בספר המתכונים'}
      subtitle={
        selectedTip
          ? undefined
          : uniqueVersions.size === 1
            ? `גרסה ${tips[0].version || currentVersion}`
            : `עדכונים חדשים עד גרסה ${currentVersion}`
      }
      testID="whats-new-modal"
    >
      {selectedTip ? (
        <TipGuideView
          tip={selectedTip}
          onBack={() => setSelectedTip(null)}
          onDismiss={handleClose}
        />
      ) : (
        <View style={styles.listContainer}>
          <View style={styles.rowsCard}>
            {tips.map((tip, idx) => {
              const accent = toneColors(tip.tone);
              return (
                <Pressable
                  key={tip.id}
                  testID={`whats-new-row-${tip.id}`}
                  onPress={() => setSelectedTip(tip)}
                  style={({ pressed }) => [
                    styles.row,
                    idx < tips.length - 1 && styles.rowDivider,
                    pressed && styles.rowPressed,
                  ]}
                >
                  <View style={[styles.rowIcon, { backgroundColor: accent.bg }]}>
                    <Ionicons name={tip.icon as any} size={20} color={accent.fg} />
                  </View>
                  <View style={styles.rowText}>
                    <View style={styles.rowTitleLine}>
                      <Text style={styles.rowTitle} numberOfLines={1}>
                        {tip.title}
                      </Text>
                      {showPerRowVersion && tip.version ? (
                        <Badge label={`v${tip.version}`} tone="neutral" />
                      ) : null}
                    </View>
                    <Text style={styles.rowSummary} numberOfLines={2}>
                      {tip.summary}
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
      )}
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  listContainer: {
    gap: spacing.md,
    paddingBottom: spacing.xs,
  },
  rowsCard: {
    backgroundColor: colors.surface1,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.hairline,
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
  rowTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  rowTitle: {
    flexShrink: 1,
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
