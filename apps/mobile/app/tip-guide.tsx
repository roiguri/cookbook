import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getTipsForPlatform } from '@cookbook/core/cookbook-tips';
import { colors, fontStyles, radii, shadows, spacing, statusColors } from '@/theme';
import { Button, useToast } from '@/components/ui';
import { useOnboarding } from '@/context/OnboardingContext';
import { useWhatsNew } from '@/context/WhatsNewContext';
import { useSession } from '@/context/SessionContext';
import { WidgetBridge } from '@/services/native/widget-bridge';
import type { PreviewableWidgetKey } from '@/components/onboarding/WidgetPreviewCard';
import { TIP_WIDGET_CHOICES, TipPreviewCard } from '@/components/tips/TipPreviewCard';

/**
 * Framed editorial Feature Guide pager.
 * - Marks each viewed tip as seen in `WhatsNewContext`.
 * - RTL right-to-left navigation: right button (`>`) = Previous, left button (`<`) = Next.
 * - Page indicator dots directly below the bottom thumb bar.
 * - Pressing Back when opened from `WhatsNewModal` (`fromWhatsNew=1`) reopens `WhatsNewModal`.
 */
export default function TipGuideScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const { replayOnboarding } = useOnboarding();
  const { markTipSeen, reopenWhatsNew } = useWhatsNew();
  const { role, isApproved } = useSession();
  const params = useLocalSearchParams<{ tipId?: string; scope?: string; fromWhatsNew?: string }>();
  const reopenedRef = useRef(false);

  // Reopen What's New bottom sheet on ANY back navigation (header button OR Android hardware/gesture back)
  useEffect(() => {
    if (params.fromWhatsNew !== '1') return;
    return navigation.addListener('beforeRemove', () => {
      if (!reopenedRef.current) {
        reopenedRef.current = true;
        reopenWhatsNew();
      }
    });
  }, [navigation, params.fromWhatsNew, reopenWhatsNew]);

  const runtimePlatform = Platform.OS === 'ios' ? 'ios' : 'android';
  const tips = useMemo(() => {
    const all = getTipsForPlatform(runtimePlatform, { role });
    if (params.scope === 'new') {
      const onlyNew = all.filter((t) => Boolean(t.version));
      return onlyNew.length > 0 ? onlyNew : all;
    }
    return all;
  }, [runtimePlatform, role, params.scope]);

  const initialIndex = useMemo(() => {
    if (!params.tipId) return 0;
    const idx = tips.findIndex((t) => t.id === params.tipId);
    return idx >= 0 ? idx : 0;
  }, [tips, params.tipId]);

  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [selectedWidget, setSelectedWidget] = useState<PreviewableWidgetKey>('shortcuts');
  const [pinnedWidgets, setPinnedWidgets] = useState<PreviewableWidgetKey[]>([]);
  const [widgetFeedback, setWidgetFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setCurrentIndex(initialIndex);
  }, [initialIndex]);

  const tip = tips[currentIndex] || tips[0];

  useEffect(() => {
    if (tip?.id) markTipSeen(tip.id);
  }, [tip?.id, markTipSeen]);

  if (!tip) return null;

  const canPrev = currentIndex > 0;
  const canNext = currentIndex < tips.length - 1;

  const handleBack = () => {
    router.back();
  };

  const handlePrimaryAction = async () => {
    if (!tip.action) {
      handleBack();
      return;
    }

    if (tip.action.type === 'replay-onboarding') {
      replayOnboarding();
      return;
    }

    if (tip.action.type === 'pin-widget') {
      if (Platform.OS !== 'android' || busy) return;
      setBusy(true);
      setWidgetFeedback(null);
      try {
        const ok = await WidgetBridge.requestPinWidget(selectedWidget);
        if (ok) {
          setPinnedWidgets((prev) =>
            prev.includes(selectedWidget) ? prev : [...prev, selectedWidget],
          );
          const label =
            TIP_WIDGET_CHOICES.find((c) => c.key === selectedWidget)?.label || 'הווידג׳ט';
          setWidgetFeedback(`נשלח להוספה למסך הבית: ${label}`);
        } else {
          setWidgetFeedback('ניתן להוסיף ווידג׳טים בלחיצה ארוכה על מסך הבית');
        }
      } catch {
        showToast('ניתן להוסיף ווידג׳טים בלחיצה ארוכה על מסך הבית', 'info');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (tip.action.type === 'route') {
      router.push(tip.action.route as any);
    }
  };

  return (
    <View testID={`tip-guide-${tip.id}`} style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Pressable
          testID="tip-guide-back-btn"
          accessibilityLabel="חזרה"
          onPress={handleBack}
          style={({ pressed }) => [styles.circleBtn, pressed && styles.circleBtnPressed]}
        >
          <Ionicons name="arrow-forward" size={20} color={colors.ink} />
        </Pressable>
        <Text style={styles.topTitle} numberOfLines={1}>
          {tip.title}
        </Text>
      </View>

      {/* Framed Editorial Guide Card */}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.guideFrame, shadows.level1]}>
          <TipPreviewCard
            tip={tip}
            isApproved={isApproved}
            selectedWidget={selectedWidget}
            pinnedWidgets={pinnedWidgets}
            widgetFeedback={widgetFeedback}
            onSelectWidget={(key) => {
              setSelectedWidget(key);
              setWidgetFeedback(null);
            }}
          />

          <Text style={styles.headline}>{tip.headline}</Text>

          <View style={styles.stepsList}>
            {tip.steps.map((step, idx) => (
              <View key={idx} style={styles.stepRow}>
                <View style={styles.stepDot}>
                  <Text style={styles.stepDotText}>{idx + 1}</Text>
                </View>
                <Text style={styles.stepText}>{step}</Text>
              </View>
            ))}
          </View>
        </View>
      </ScrollView>

      {/* RTL Right-to-Left Bottom Bar + Page Indicator Dots */}
      <View
        style={[styles.footer, { paddingBottom: Math.max(insets.bottom, spacing.md) + spacing.xs }]}
      >
        <View style={styles.bottomBar}>
          {/* First child in RTL = physical RIGHT = Previous (points right >) */}
          <Pressable
            testID="tip-guide-prev-btn"
            accessibilityLabel="הקודם"
            disabled={!canPrev}
            onPress={() => setCurrentIndex((i) => Math.max(0, i - 1))}
            style={({ pressed }) => [
              styles.arrowBtn,
              !canPrev && styles.arrowBtnDisabled,
              pressed && canPrev && styles.circleBtnPressed,
            ]}
          >
            <Ionicons name="chevron-forward" size={20} color={canPrev ? colors.ink : colors.ink4} />
          </Pressable>

          <View style={styles.ctaWrap}>
            <Button
              testID="tip-guide-action-btn"
              label={tip.action ? tip.action.label : 'הבנתי'}
              variant="primary"
              loading={busy}
              onPress={() => void handlePrimaryAction()}
            />
          </View>

          {/* Last child in RTL = physical LEFT = Next (points left <) */}
          <Pressable
            testID="tip-guide-next-btn"
            accessibilityLabel="הבא"
            disabled={!canNext}
            onPress={() => setCurrentIndex((i) => Math.min(tips.length - 1, i + 1))}
            style={({ pressed }) => [
              styles.arrowBtn,
              canNext && styles.arrowBtnActive,
              !canNext && styles.arrowBtnDisabled,
              pressed && canNext && styles.circleBtnPressed,
            ]}
          >
            <Ionicons
              name="chevron-back"
              size={20}
              color={canNext ? colors.primaryDark : colors.ink4}
            />
          </Pressable>
        </View>

        {/* Page Indicator Dots */}
        {tips.length > 1 ? (
          <View testID="tip-guide-page-dots" style={styles.pageDots}>
            {tips.map((t, idx) => (
              <View key={t.id} style={[styles.dot, idx === currentIndex && styles.dotActive]} />
            ))}
          </View>
        ) : null}
      </View>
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
  circleBtnPressed: {
    opacity: 0.72,
  },
  topTitle: {
    flex: 1,
    fontSize: 20,
    ...fontStyles.heading,
    color: colors.ink,
    textAlign: 'left',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xl,
  },
  guideFrame: {
    backgroundColor: colors.surface1,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.primaryBright,
    padding: spacing.lg,
    gap: spacing.lg,
  },
  headline: {
    fontSize: 20,
    lineHeight: 27,
    ...fontStyles.heading,
    color: colors.ink,
    textAlign: 'left',
  },
  stepsList: {
    gap: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  stepDot: {
    width: 22,
    height: 22,
    borderRadius: radii.pill,
    backgroundColor: colors.primaryDark,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  stepDotText: {
    fontSize: 12,
    ...fontStyles.heading,
    color: colors.surface1,
  },
  stepText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 21,
    ...fontStyles.body,
    color: colors.ink2,
    textAlign: 'left',
  },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    backgroundColor: colors.surface0,
    gap: spacing.sm,
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  arrowBtn: {
    width: 46,
    height: 46,
    borderRadius: radii.pill,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowBtnActive: {
    backgroundColor: statusColors.approvedBg,
  },
  arrowBtnDisabled: {
    opacity: 0.35,
  },
  ctaWrap: {
    flex: 1,
  },
  pageDots: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingTop: 2,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.hairlineStrong,
  },
  dotActive: {
    width: 20,
    backgroundColor: colors.primaryDark,
  },
});
