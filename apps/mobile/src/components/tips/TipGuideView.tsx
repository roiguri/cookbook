import React, { useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import type { CookbookTip, TipTone } from '@cookbook/core/cookbook-tips';
import { colors, fontStyles, radii, spacing, statusColors } from '@/theme';
import { Badge, Button, useToast } from '@/components/ui';
import { WidgetBridge } from '@/services/native/widget-bridge';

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

export interface TipGuideViewProps {
  tip: CookbookTip;
  onBack?: () => void;
  onDismiss: () => void | Promise<void>;
}

/**
 * Pixel-Tips-style detail guide rendered inside a `ModalSheet`, with a
 * thumb-reachable bottom action bar (`נסו עכשיו` / `הבנתי` + `חזרה`).
 */
export function TipGuideView({ tip, onBack, onDismiss }: TipGuideViewProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);

  const accent = toneColors(tip.tone);

  const handlePrimaryAction = async () => {
    if (!tip.action) {
      await onDismiss();
      return;
    }

    if (tip.action.type === 'pin-widget') {
      if (Platform.OS !== 'android' || busy) return;
      setBusy(true);
      try {
        const ok = await WidgetBridge.requestPinWidget('shortcuts');
        if (ok) {
          showToast('נשלח להוספה למסך הבית', 'success');
        } else {
          showToast('ניתן להוסיף ווידג׳טים בלחיצה ארוכה על מסך הבית', 'info');
        }
      } catch {
        showToast('ניתן להוסיף ווידג׳טים בלחיצה ארוכה על מסך הבית', 'info');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (tip.action.type === 'route') {
      await onDismiss();
      router.push(tip.action.route as any);
    }
  };

  return (
    <View testID={`tip-guide-${tip.id}`} style={styles.container}>
      <View style={styles.headerRow}>
        <View style={[styles.iconCircle, { backgroundColor: accent.bg }]}>
          <Ionicons name={tip.icon as any} size={24} color={accent.fg} />
        </View>
        <View style={styles.headerText}>
          {tip.version ? (
            <View style={styles.badgeWrap}>
              <Badge label={`חדש בגרסה ${tip.version}`} tone="primary" />
            </View>
          ) : null}
          <Text style={styles.title}>{tip.title}</Text>
        </View>
      </View>

      <Text style={styles.summary}>{tip.summary}</Text>

      <View style={styles.stepsCard}>
        <Text style={styles.stepsHeading}>איך משתמשים?</Text>
        {tip.steps.map((step, idx) => (
          <View key={idx} style={styles.stepRow}>
            <View style={styles.stepNumber}>
              <Text style={styles.stepNumberText}>{idx + 1}</Text>
            </View>
            <Text style={styles.stepText}>{step}</Text>
          </View>
        ))}
      </View>

      {/* Thumb-reachable bottom action bar */}
      <View style={styles.bottomBar}>
        {onBack ? (
          <View style={styles.backBtnWrap}>
            <Button testID="tip-guide-back-btn" label="חזרה" variant="secondary" onPress={onBack} />
          </View>
        ) : null}
        <View style={styles.primaryBtnWrap}>
          <Button
            testID="tip-guide-action-btn"
            label={tip.action ? tip.action.label : 'הבנתי'}
            variant="primary"
            loading={busy}
            onPress={() => void handlePrimaryAction()}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
    paddingBottom: spacing.sm,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: {
    flex: 1,
    gap: spacing.xs,
  },
  badgeWrap: {
    alignSelf: 'flex-start',
  },
  title: {
    fontSize: 19,
    ...fontStyles.heading,
    color: colors.ink,
    textAlign: 'left',
  },
  summary: {
    fontSize: 15,
    lineHeight: 22,
    ...fontStyles.body,
    color: colors.ink2,
    textAlign: 'left',
  },
  stepsCard: {
    backgroundColor: colors.surface1,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: spacing.md,
    gap: spacing.sm,
  },
  stepsHeading: {
    fontSize: 13,
    ...fontStyles.bodyBold,
    color: colors.ink3,
    textAlign: 'left',
    marginBottom: 2,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  stepNumber: {
    width: 22,
    height: 22,
    borderRadius: radii.pill,
    backgroundColor: statusColors.approvedBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  stepNumberText: {
    fontSize: 12,
    ...fontStyles.heading,
    color: statusColors.approvedText,
  },
  stepText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    ...fontStyles.body,
    color: colors.ink,
    textAlign: 'left',
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  backBtnWrap: {
    minWidth: 92,
  },
  primaryBtnWrap: {
    flex: 1,
  },
});
