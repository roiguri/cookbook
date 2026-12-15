import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TrueSheet, type SheetDetent } from '@lodev09/react-native-true-sheet';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontStyles, radii, spacing, typeScale } from '@/theme';
import { PressableScale } from './PressableScale';

export const SHEET_SIZE_RATIOS = {
  compact: 0.5,
  medium: 0.72,
  tall: 0.86,
  full: 0.94,
  /** Fits content naturally up to 92% of screen height — opens in full with no scroll when content fits. */
  auto: 0.92,
} as const;

export type ModalSheetSize = keyof typeof SHEET_SIZE_RATIOS;

export interface ModalSheetProps {
  visible: boolean;
  title?: string;
  subtitle?: string;
  header?: React.ReactNode;
  footer?: React.ReactNode;
  headerTone?: 'default' | 'surface2';
  footerTone?: 'default' | 'surface1';
  closeTestID?: string;
  onClose: () => void;
  children: React.ReactNode;
  testID?: string;
  scrollable?: boolean;
  bodyPadding?: boolean;
  /** Preset max-height sizing (default 'auto' — opens full without scroll when content fits). */
  size?: ModalSheetSize;
  /** Optional explicit max height ratio override (0–1). Takes precedence over `size`. */
  maxHeightRatio?: number;
  /** Initial height ratio (0–1) when `expandable` is true (default 0.72). */
  initialHeightRatio?: number;
  /**
   * Optional measured natural height of `children` when `scrollable={false}` and `expandable={true}`.
   * Ensures an expandable sheet never opens or expands taller than its actual content.
   */
  contentHeight?: number;
  /** Enables pull-up expand detent (drag up to expand to fit content, down to collapse/close). */
  expandable?: boolean;
  /** Allows swiping down or tapping backdrop to dismiss the sheet (default true). */
  swipeToDismiss?: boolean;
  /** Allows vertical sheet drag gesture (defaults to swipeToDismiss || expandable). */
  draggable?: boolean;
}

const GRABBER_OPTIONS = {
  width: 38,
  height: 4,
  topMargin: 8,
  color: colors.hairlineStrong,
  adaptive: false,
} as const;

const ACCESSIBILITY_OPTIONS = {
  grabberLabel: 'ידית גרירה',
  expandActionLabel: 'הרחב',
  collapseActionLabel: 'כווץ',
  paneTitle: 'חלונית תחתונה',
} as const;

export function ModalSheet({
  visible,
  title,
  subtitle,
  header,
  footer,
  headerTone: _headerTone = 'default',
  footerTone = 'default',
  closeTestID,
  onClose,
  children,
  testID,
  scrollable = true,
  bodyPadding = true,
  size = 'auto',
  maxHeightRatio,
  initialHeightRatio = 0.72,
  contentHeight,
  expandable = false,
  swipeToDismiss = true,
  draggable,
}: ModalSheetProps) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();

  const sheetRef = useRef<TrueSheet>(null);
  const isPresentedRef = useRef(false);
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [headerHeight, setHeaderHeight] = useState(0);
  const [footerHeight, setFooterHeight] = useState(0);

  const safeTopClearance = Math.max(insets.top, 20) + spacing.sm;
  const resolvedMaxRatio = maxHeightRatio ?? SHEET_SIZE_RATIOS[size];
  const maxContentHeightPx = Math.min(
    Math.round(windowHeight * resolvedMaxRatio),
    Math.max(320, Math.round(windowHeight - safeTopClearance)),
  );

  // For expandable sheets (e.g. ShoppingListSheet), only offer an upper expand detent if
  // measured content actually overflows the initial detent, and clamp the upper detent to fit content.
  const expandableDetents = useMemo<SheetDetent[] | null>(() => {
    if (!expandable) return null;
    const initialPx = Math.round(windowHeight * initialHeightRatio);

    if (contentHeight != null && contentHeight > 0 && windowHeight > 0) {
      const totalNeededPx =
        headerHeight + contentHeight + footerHeight + Math.max(insets.bottom, spacing.md);
      if (totalNeededPx <= initialPx + 24) {
        return ['auto'];
      }
      const targetMaxRatio = Math.min(
        resolvedMaxRatio,
        Math.max(initialHeightRatio + 0.08, totalNeededPx / windowHeight),
      );
      return [initialHeightRatio, Number(targetMaxRatio.toFixed(2))];
    }

    return [initialHeightRatio, resolvedMaxRatio];
  }, [
    expandable,
    windowHeight,
    initialHeightRatio,
    contentHeight,
    headerHeight,
    footerHeight,
    insets.bottom,
    resolvedMaxRatio,
  ]);

  const detents = useMemo<SheetDetent[]>(() => expandableDetents ?? ['auto'], [expandableDetents]);

  // Only enable native TrueSheet `scrollable` mode when using fractional detents (expandable overflow).
  // When using `['auto']`, TrueSheet sizes to intrinsic content height and inner ScrollViews still
  // scroll via `nestedScrollEnabled` if clamped by `maxContentHeight`.
  const useNativeScrollable = detents[0] !== 'auto';

  const presentRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearPresentRetry = useCallback(() => {
    if (presentRetryTimerRef.current !== null) {
      clearTimeout(presentRetryTimerRef.current);
      presentRetryTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    clearPresentRetry();
    if (visible && !isPresentedRef.current) {
      let cancelled = false;
      const retryDelaysMs = [180, 350, 550];

      const attemptPresent = (attempt: number) => {
        if (cancelled || !visibleRef.current) return;
        isPresentedRef.current = true;
        const promise = sheetRef.current?.present(0);
        if (!promise) {
          isPresentedRef.current = false;
          if (attempt < retryDelaysMs.length) {
            presentRetryTimerRef.current = setTimeout(
              () => attemptPresent(attempt + 1),
              retryDelaysMs[attempt],
            );
          }
          return;
        }
        promise.catch(() => {
          isPresentedRef.current = false;
          // On iOS, calling present() while a UINavigationController push transition is still
          // in flight (e.g. deep-linking straight to /propose-recipe?importUrl=...) rejects.
          // Retry briefly while `visible` remains true so the sheet opens once navigation settles.
          if (!cancelled && visibleRef.current && attempt < retryDelaysMs.length) {
            presentRetryTimerRef.current = setTimeout(
              () => attemptPresent(attempt + 1),
              retryDelaysMs[attempt],
            );
          }
        });
      };

      attemptPresent(0);
      return () => {
        cancelled = true;
        clearPresentRetry();
      };
    } else if (!visible && isPresentedRef.current) {
      isPresentedRef.current = false;
      sheetRef.current?.dismiss().catch(() => {});
    }
  }, [visible, clearPresentRetry]);

  useEffect(() => {
    return () => {
      clearPresentRetry();
      if (isPresentedRef.current) {
        isPresentedRef.current = false;
        sheetRef.current?.dismiss(false).catch(() => {});
      }
    };
  }, [clearPresentRetry]);

  const handleDidDismiss = useCallback(() => {
    isPresentedRef.current = false;
    if (visibleRef.current) {
      onCloseRef.current();
    }
  }, []);

  const handleClosePress = useCallback(() => {
    onCloseRef.current();
  }, []);

  const headerElement = useMemo(() => {
    if (header) {
      return (
        <View
          onLayout={(e) => setHeaderHeight(e.nativeEvent.layout.height)}
          style={[styles.headerOuter, styles.headerBordered]}
        >
          {header}
        </View>
      );
    }

    if (!title) {
      return undefined;
    }

    return (
      <View
        onLayout={(e) => setHeaderHeight(e.nativeEvent.layout.height)}
        style={[styles.headerOuter, styles.headerBordered]}
      >
        <View style={styles.header}>
          <View style={styles.titleBlock}>
            <Text style={styles.title} numberOfLines={2} maxFontSizeMultiplier={1.25}>
              {title}
            </Text>
            {subtitle ? (
              <Text style={styles.subtitle} numberOfLines={2} maxFontSizeMultiplier={1.2}>
                {subtitle}
              </Text>
            ) : null}
          </View>
          <PressableScale
            variant="icon"
            testID={closeTestID}
            onPress={handleClosePress}
            accessibilityRole="button"
            accessibilityLabel="סגור"
            hitSlop={4}
            style={styles.closeBtnPill}
          >
            <Ionicons name="close" size={18} color={colors.ink2} />
          </PressableScale>
        </View>
      </View>
    );
  }, [header, title, subtitle, closeTestID, handleClosePress]);

  const footerElement = useMemo(() => {
    if (!footer) return undefined;
    return (
      <View
        onLayout={(e) => setFooterHeight(e.nativeEvent.layout.height)}
        style={[
          styles.footerWrap,
          footerTone === 'surface1' && styles.footerWrapSurface1,
          { paddingBottom: Math.max(insets.bottom, spacing.md) },
        ]}
      >
        {footer}
      </View>
    );
  }, [footer, footerTone, insets.bottom]);

  // Reserve room at the bottom of the content so TrueSheet's floating footer never covers content
  // and `auto` detent accounts for the full height of content + footer.
  const reservedBottomPadding = footer ? Math.max(footerHeight, 76) : bodyPadding ? spacing.lg : 0;

  return (
    <TrueSheet
      ref={sheetRef}
      detents={detents}
      maxContentHeight={maxContentHeightPx}
      backgroundColor={colors.surface0}
      cornerRadius={radii.xl}
      grabber
      grabberOptions={GRABBER_OPTIONS}
      accessibilityOptions={ACCESSIBILITY_OPTIONS}
      dismissible={swipeToDismiss}
      draggable={draggable ?? (swipeToDismiss || expandable)}
      dimmed
      insetAdjustment="automatic"
      scrollable={useNativeScrollable}
      scrollableOptions={{ scrollingExpandsSheet: true }}
      header={headerElement}
      footer={footerElement}
      footerOptions={footer ? { keyboardOffset: -insets.bottom } : undefined}
      onDidDismiss={handleDidDismiss}
    >
      <View
        testID={testID}
        collapsable={false}
        style={[
          useNativeScrollable ? styles.bodyFlex : styles.bodyShrink,
          !headerElement && styles.topGrabberClearance,
        ]}
      >
        {scrollable ? (
          <ScrollView
            nestedScrollEnabled
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            style={useNativeScrollable ? styles.bodyFlex : styles.bodyShrink}
            contentContainerStyle={[
              bodyPadding && styles.bodyPadded,
              { paddingBottom: reservedBottomPadding },
            ]}
          >
            {children}
          </ScrollView>
        ) : (
          <View
            style={[
              useNativeScrollable ? styles.bodyFlex : styles.bodyShrink,
              bodyPadding && styles.bodyPadded,
              { paddingBottom: reservedBottomPadding },
            ]}
          >
            {children}
          </View>
        )}
      </View>
    </TrueSheet>
  );
}

const styles = StyleSheet.create({
  headerOuter: {
    backgroundColor: colors.surface1,
    paddingTop: 22,
  },
  headerBordered: {
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: 14,
    gap: spacing.md,
  },
  titleBlock: {
    flex: 1,
    minWidth: 0,
    gap: 3,
    paddingTop: 2,
  },
  title: {
    fontSize: 28,
    lineHeight: 32,
    ...fontStyles.display,
    color: colors.ink,
    textAlign: 'left',
    includeFontPadding: false,
  },
  subtitle: {
    fontSize: typeScale.stepMinus1,
    lineHeight: 18,
    ...fontStyles.body,
    color: colors.ink3,
    textAlign: 'left',
  },
  closeBtnPill: {
    width: 36,
    height: 36,
    borderRadius: radii.pill,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  topGrabberClearance: {
    paddingTop: 22,
  },
  bodyFlex: {
    flex: 1,
  },
  bodyShrink: {
    flexShrink: 1,
  },
  bodyPadded: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  footerWrap: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
    backgroundColor: colors.surface0,
  },
  footerWrapSurface1: {
    backgroundColor: colors.surface1,
  },
});
