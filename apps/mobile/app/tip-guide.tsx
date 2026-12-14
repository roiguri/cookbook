import React, { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getTipsForPlatform } from '@cookbook/core/cookbook-tips';
import { colors, fontStyles, radii, spacing, statusColors } from '@/theme';
import { Button, useToast } from '@/components/ui';
import { useOnboarding } from '@/context/OnboardingContext';
import { WidgetBridge } from '@/services/native/widget-bridge';
import type { PreviewableWidgetKey } from '@/components/onboarding/WidgetPreviewCard';
import { TIP_WIDGET_CHOICES, TipPreviewCard } from '@/components/tips/TipPreviewCard';

/**
 * Pixel-Tips-style full-screen Feature Guide pager.
 * Reached from the `טיפים ומדריכים` Hub or the "What's New" ModalSheet.
 */
export default function TipGuideScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const { replayOnboarding } = useOnboarding();
  const params = useLocalSearchParams<{ tipId?: string; scope?: string }>();

  const runtimePlatform = Platform.OS === 'ios' ? 'ios' : 'android';
  const tips = useMemo(() => {
    const all = getTipsForPlatform(runtimePlatform);
    if (params.scope === 'new') {
      const onlyNew = all.filter((t) => Boolean(t.version));
      return onlyNew.length > 0 ? onlyNew : all;
    }
    return all;
  }, [runtimePlatform, params.scope]);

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
  if (!tip) return null;

  const canPrev = currentIndex > 0;
  const canNext = currentIndex < tips.length - 1;

  const handlePrimaryAction = async () => {
    if (!tip.action) {
      router.back();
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
      {/* Clean top bar */}
      <View style={styles.topBar}>
        <Pressable
          testID="tip-guide-back-btn"
          accessibilityLabel="חזרה"
          onPress={() => router.back()}
          style={({ pressed }) => [styles.circleBtn, pressed && styles.circleBtnPressed]}
        >
          <Ionicons name="arrow-forward" size={20} color={colors.ink} />
        </Pressable>
        <Text style={styles.topTitle} numberOfLines={1}>
          {tip.title}
        </Text>
      </View>

      {/* Airy parchment guide body (no nested boxes around steps) */}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.body}
        showsVerticalScrollIndicator={false}
      >
        <TipPreviewCard
          tip={tip}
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
      </ScrollView>

      {/* Pixel-Tips-style floating thumb bar: physical left = Previous (<), center = CTA pill, physical right = Next (>) */}
      <View
        style={[
          styles.bottomBar,
          { paddingBottom: Math.max(insets.bottom, spacing.md) + spacing.xs },
        ]}
      >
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
            name="chevron-forward"
            size={20}
            color={canNext ? statusColors.pendingText : colors.ink4}
          />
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
          <Ionicons name="chevron-back" size={20} color={canPrev ? colors.ink : colors.ink4} />
        </Pressable>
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
  body: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xl,
    gap: spacing.xl,
  },
  headline: {
    fontSize: 22,
    lineHeight: 29,
    ...fontStyles.heading,
    color: colors.ink,
    textAlign: 'left',
  },
  stepsList: {
    gap: spacing.md,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  stepDot: {
    width: 24,
    height: 24,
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
    fontSize: 15,
    lineHeight: 22,
    ...fontStyles.body,
    color: colors.ink2,
    textAlign: 'left',
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    backgroundColor: colors.surface0,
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
    backgroundColor: statusColors.pendingBg,
  },
  arrowBtnDisabled: {
    opacity: 0.38,
  },
  ctaWrap: {
    flex: 1,
  },
});
