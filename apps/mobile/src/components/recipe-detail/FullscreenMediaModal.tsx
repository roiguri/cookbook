import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  I18nManager,
  Modal,
  StatusBar,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { WebView } from 'react-native-webview';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontStyles, radii, spacing, statusColors, typeScale } from '@/theme';
import { PressableScale } from '@/components/ui';

export interface FullscreenMediaItem {
  id?: string;
  type: 'image' | 'video';
  uri: string;
  caption?: string;
}

export interface FullscreenMediaModalProps {
  visible: boolean;
  items: FullscreenMediaItem[];
  initialIndex?: number;
  onClose: () => void;
  /** Render as an absolute overlay instead of a native Modal (safe inside another Modal). */
  inline?: boolean;
}

const MIN_ZOOM_SCALE = 1;
const TOGGLE_ZOOM_SCALE = 2.25;
const MAX_ZOOM_SCALE = 4;
const SWIPE_DISTANCE_THRESHOLD = 60;
const SWIPE_VELOCITY_THRESHOLD = 450;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function buildVideoHtml(videoUrl: string): string {
  const safeUrl = escapeHtmlAttr(videoUrl);
  return `<!DOCTYPE html>
<html lang="he" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
  <style>
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      background: ${colors.ink};
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
    }
    video {
      width: 100%;
      height: 100%;
      max-width: 100vw;
      max-height: 100vh;
      object-fit: contain;
      background: ${colors.ink};
    }
  </style>
</head>
<body>
  <video controls playsinline webkit-playsinline preload="metadata" src="${safeUrl}"></video>
</body>
</html>`;
}

export function FullscreenMediaModal({
  visible,
  items,
  initialIndex = 0,
  onClose,
  inline = false,
}: FullscreenMediaModalProps) {
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();

  const [activeIndex, setActiveIndex] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const [mediaLoading, setMediaLoading] = useState(false);

  const stageHeight = Math.max(260, screenHeight - insets.top - insets.bottom - 148);

  const scaleAnim = useRef(new Animated.Value(MIN_ZOOM_SCALE)).current;
  const translateXAnim = useRef(new Animated.Value(0)).current;
  const translateYAnim = useRef(new Animated.Value(0)).current;

  const currentScaleRef = useRef(MIN_ZOOM_SCALE);
  const savedScaleRef = useRef(MIN_ZOOM_SCALE);
  const savedXRef = useRef(0);
  const savedYRef = useRef(0);
  const containerSizeRef = useRef({ width: screenWidth || 320, height: stageHeight });

  useEffect(() => {
    containerSizeRef.current = {
      width: screenWidth || containerSizeRef.current.width,
      height: stageHeight || containerSizeRef.current.height,
    };
  }, [screenWidth, stageHeight]);

  const resetTransformImmediate = useCallback(() => {
    currentScaleRef.current = MIN_ZOOM_SCALE;
    savedScaleRef.current = MIN_ZOOM_SCALE;
    savedXRef.current = 0;
    savedYRef.current = 0;
    scaleAnim.setValue(MIN_ZOOM_SCALE);
    translateXAnim.setValue(0);
    translateYAnim.setValue(0);
    setZoomed(false);
  }, [scaleAnim, translateXAnim, translateYAnim]);

  useEffect(() => {
    if (!visible) {
      resetTransformImmediate();
      setMediaLoading(false);
      return;
    }
    const clamped = Math.max(0, Math.min(initialIndex, Math.max(0, items.length - 1)));
    setActiveIndex(clamped);
    resetTransformImmediate();
    setMediaLoading(true);
  }, [visible, initialIndex, items.length, resetTransformImmediate]);

  useEffect(() => {
    resetTransformImmediate();
  }, [activeIndex, resetTransformImmediate]);

  const currentItem = items[activeIndex] ?? null;
  const hasMultiple = items.length > 1;

  const clampTranslations = useCallback((x: number, y: number, scale: number) => {
    const { width, height } = containerSizeRef.current;
    const maxX = Math.max(0, (width * (scale - 1)) / 2);
    const maxY = Math.max(0, (height * (scale - 1)) / 2);
    return {
      x: clamp(x, -maxX, maxX),
      y: clamp(y, -maxY, maxY),
    };
  }, []);

  const animateToTransform = useCallback(
    (targetScale: number, targetX: number, targetY: number) => {
      const clampedScale = clamp(targetScale, MIN_ZOOM_SCALE, MAX_ZOOM_SCALE);
      const bounded =
        clampedScale <= 1.02 ? { x: 0, y: 0 } : clampTranslations(targetX, targetY, clampedScale);
      const finalScale = clampedScale <= 1.02 ? MIN_ZOOM_SCALE : clampedScale;

      currentScaleRef.current = finalScale;
      savedScaleRef.current = finalScale;
      savedXRef.current = bounded.x;
      savedYRef.current = bounded.y;
      setZoomed(finalScale > 1.02);

      Animated.parallel([
        Animated.spring(scaleAnim, {
          toValue: finalScale,
          useNativeDriver: true,
          speed: 24,
          bounciness: 2,
        }),
        Animated.spring(translateXAnim, {
          toValue: bounded.x,
          useNativeDriver: true,
          speed: 24,
          bounciness: 2,
        }),
        Animated.spring(translateYAnim, {
          toValue: bounded.y,
          useNativeDriver: true,
          speed: 24,
          bounciness: 2,
        }),
      ]).start();
    },
    [clampTranslations, scaleAnim, translateXAnim, translateYAnim],
  );

  const toggleZoom = useCallback(() => {
    if (currentScaleRef.current > 1.05) {
      animateToTransform(MIN_ZOOM_SCALE, 0, 0);
    } else {
      animateToTransform(TOGGLE_ZOOM_SCALE, 0, 0);
    }
  }, [animateToTransform]);

  const handlePrev = useCallback(() => {
    if (activeIndex <= 0) return;
    setActiveIndex((idx) => Math.max(0, idx - 1));
    setMediaLoading(true);
  }, [activeIndex]);

  const handleNext = useCallback(() => {
    if (activeIndex >= items.length - 1) return;
    setActiveIndex((idx) => Math.min(items.length - 1, idx + 1));
    setMediaLoading(true);
  }, [activeIndex, items.length]);

  const callbacksRef = useRef({
    canGoPrev: activeIndex > 0,
    canGoNext: activeIndex < items.length - 1,
    hasMultiple,
    onPrev: handlePrev,
    onNext: handleNext,
  });
  callbacksRef.current = {
    canGoPrev: activeIndex > 0,
    canGoNext: activeIndex < items.length - 1,
    hasMultiple,
    onPrev: handlePrev,
    onNext: handleNext,
  };

  const handleStageLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width > 0 && height > 0) {
      containerSizeRef.current = { width, height };
    }
  }, []);

  const composedGesture = useMemo(() => {
    const doubleTap = Gesture.Tap()
      .numberOfTaps(2)
      .maxDuration(260)
      .maxDistance(24)
      .runOnJS(true)
      .onEnd((event, success) => {
        if (!success) return;
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

        if (currentScaleRef.current > 1.05) {
          animateToTransform(MIN_ZOOM_SCALE, 0, 0);
        } else {
          const { width, height } = containerSizeRef.current;
          const focusOffsetX = (width / 2 - event.x) * (TOGGLE_ZOOM_SCALE - 1);
          const focusOffsetY = (height / 2 - event.y) * (TOGGLE_ZOOM_SCALE - 1);
          animateToTransform(TOGGLE_ZOOM_SCALE, focusOffsetX, focusOffsetY);
        }
      });

    const pinch = Gesture.Pinch()
      .runOnJS(true)
      .onStart(() => {
        savedScaleRef.current = currentScaleRef.current;
      })
      .onUpdate((event) => {
        const nextScale = clamp(savedScaleRef.current * event.scale, 0.85, MAX_ZOOM_SCALE);
        currentScaleRef.current = nextScale;
        scaleAnim.setValue(nextScale);
      })
      .onEnd(() => {
        if (currentScaleRef.current <= 1.05) {
          animateToTransform(MIN_ZOOM_SCALE, 0, 0);
        } else {
          const clampedScale = clamp(currentScaleRef.current, 1.05, MAX_ZOOM_SCALE);
          const bounded = clampTranslations(savedXRef.current, savedYRef.current, clampedScale);
          animateToTransform(clampedScale, bounded.x, bounded.y);
        }
      });

    const isRtl = I18nManager.isRTL;
    const nextDeltaSign = isRtl ? 1 : -1;

    const pan = Gesture.Pan()
      .minDistance(10)
      .maxPointers(1)
      .runOnJS(true)
      .onUpdate((event) => {
        if (savedScaleRef.current > 1.05) {
          const bounded = clampTranslations(
            savedXRef.current + event.translationX,
            savedYRef.current + event.translationY,
            savedScaleRef.current,
          );
          translateXAnim.setValue(bounded.x);
          translateYAnim.setValue(bounded.y);
          return;
        }

        const {
          hasMultiple: canSwipe,
          canGoNext: nextAllowed,
          canGoPrev: prevAllowed,
        } = callbacksRef.current;
        if (!canSwipe) return;

        const dx = event.translationX;
        const wantsNext = dx * nextDeltaSign > 0;
        const allowed = wantsNext ? nextAllowed : prevAllowed;
        const damped = allowed ? dx * 0.55 : dx * 0.22;
        translateXAnim.setValue(clamp(damped, -120, 120));
      })
      .onEnd((event) => {
        if (savedScaleRef.current > 1.05) {
          const bounded = clampTranslations(
            savedXRef.current + event.translationX,
            savedYRef.current + event.translationY,
            savedScaleRef.current,
          );
          savedXRef.current = bounded.x;
          savedYRef.current = bounded.y;
          return;
        }

        const {
          hasMultiple: canSwipe,
          canGoNext: nextAllowed,
          canGoPrev: prevAllowed,
          onNext: goNext,
          onPrev: goPrev,
        } = callbacksRef.current;

        if (canSwipe) {
          const passedDistance = Math.abs(event.translationX) >= SWIPE_DISTANCE_THRESHOLD;
          const passedVelocity = Math.abs(event.velocityX) >= SWIPE_VELOCITY_THRESHOLD;

          if (passedDistance || passedVelocity) {
            const signedDelta = event.translationX * nextDeltaSign;
            if (signedDelta > 0 && nextAllowed) {
              Haptics.selectionAsync().catch(() => {});
              translateXAnim.setValue(0);
              goNext();
              return;
            }
            if (signedDelta < 0 && prevAllowed) {
              Haptics.selectionAsync().catch(() => {});
              translateXAnim.setValue(0);
              goPrev();
              return;
            }
          }
        }

        Animated.spring(translateXAnim, {
          toValue: 0,
          useNativeDriver: true,
          speed: 28,
          bounciness: 4,
        }).start();
      });

    return Gesture.Simultaneous(doubleTap, pinch, pan);
  }, [animateToTransform, clampTranslations, scaleAnim, translateXAnim, translateYAnim]);

  const viewerBody = (
    <GestureHandlerRootView style={styles.root}>
      <View testID="recipe-fullscreen-viewer" collapsable={false} style={styles.root}>
        <StatusBar barStyle="light-content" />

        {/* Top Bar */}
        <View style={[styles.topBar, { paddingTop: Math.max(insets.top, spacing.md) }]}>
          <PressableScale
            variant="icon"
            testID="fullscreen-viewer-close-btn"
            accessibilityRole="button"
            accessibilityLabel="סגור"
            onPress={onClose}
            style={styles.topIconBtn}
          >
            <Ionicons name="close" size={24} color={colors.buttonColor} />
          </PressableScale>

          {hasMultiple ? (
            <View style={styles.counterPill}>
              <Text style={styles.counterText} maxFontSizeMultiplier={1.2}>
                {`\u2066${activeIndex + 1} / ${items.length}\u2069`}
              </Text>
            </View>
          ) : (
            <View />
          )}

          {currentItem?.type === 'image' ? (
            <PressableScale
              variant="icon"
              testID="fullscreen-viewer-zoom-btn"
              accessibilityRole="button"
              accessibilityLabel={zoomed ? 'הקטן תמונה' : 'הגדל תמונה'}
              onPress={toggleZoom}
              style={styles.topIconBtn}
            >
              <Ionicons
                name={zoomed ? 'contract-outline' : 'expand-outline'}
                size={21}
                color={colors.buttonColor}
              />
            </PressableScale>
          ) : (
            <View style={styles.topPlaceholder} />
          )}
        </View>

        {/* Media Stage */}
        <View style={[styles.stage, { height: stageHeight }]} onLayout={handleStageLayout}>
          {visible && currentItem ? (
            currentItem.type === 'video' ? (
              <View style={styles.videoWrap}>
                <WebView
                  key={currentItem.uri}
                  source={{ html: buildVideoHtml(currentItem.uri) }}
                  style={styles.videoWebView}
                  originWhitelist={['*']}
                  javaScriptEnabled
                  allowsInlineMediaPlayback
                  allowsFullscreenVideo
                  mediaPlaybackRequiresUserAction={false}
                  onLoadEnd={() => setMediaLoading(false)}
                />
                {mediaLoading ? (
                  <View pointerEvents="none" style={styles.loaderOverlay}>
                    <ActivityIndicator size="large" color={colors.buttonColor} />
                  </View>
                ) : null}
              </View>
            ) : (
              <GestureDetector gesture={composedGesture}>
                <Animated.View style={styles.gestureFill}>
                  <Animated.View
                    style={[
                      styles.imageTransformWrap,
                      {
                        transform: [
                          { translateX: translateXAnim },
                          { translateY: translateYAnim },
                          { scale: scaleAnim },
                        ],
                      },
                    ]}
                  >
                    <Image
                      source={{ uri: currentItem.uri }}
                      style={styles.fullscreenImage}
                      contentFit="contain"
                      transition={150}
                      onLoadEnd={() => setMediaLoading(false)}
                    />
                  </Animated.View>
                </Animated.View>
              </GestureDetector>
            )
          ) : null}
        </View>

        {/* Bottom Caption & Navigation Bar */}
        <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
          {currentItem?.caption ? (
            <Text style={styles.captionText}>{currentItem.caption}</Text>
          ) : currentItem?.type === 'image' ? (
            <Text style={styles.hintText} maxFontSizeMultiplier={1.25}>
              הקישו פעמיים או צבטו כדי להגדיל
            </Text>
          ) : null}

          {hasMultiple ? (
            <View style={styles.navRow}>
              <PressableScale
                testID="fullscreen-viewer-prev-btn"
                disabled={activeIndex === 0}
                onPress={handlePrev}
                accessibilityRole="button"
                accessibilityLabel="הקודם"
                hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                style={[styles.navBtn, activeIndex === 0 && styles.navBtnDisabled]}
              >
                <Ionicons name="chevron-forward" size={18} color={colors.buttonColor} />
                <Text style={styles.navBtnText} maxFontSizeMultiplier={1.2}>
                  הקודם
                </Text>
              </PressableScale>

              <View style={styles.dotsWrap}>
                {items.map((item, idx) => (
                  <View
                    key={item.id || String(idx)}
                    style={[styles.dot, idx === activeIndex && styles.dotActive]}
                  />
                ))}
              </View>

              <PressableScale
                testID="fullscreen-viewer-next-btn"
                disabled={activeIndex >= items.length - 1}
                onPress={handleNext}
                accessibilityRole="button"
                accessibilityLabel="הבא"
                hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                style={[styles.navBtn, activeIndex >= items.length - 1 && styles.navBtnDisabled]}
              >
                <Text style={styles.navBtnText} maxFontSizeMultiplier={1.2}>
                  הבא
                </Text>
                <Ionicons name="chevron-back" size={18} color={colors.buttonColor} />
              </PressableScale>
            </View>
          ) : null}
        </View>
      </View>
    </GestureHandlerRootView>
  );

  if (inline) {
    if (!visible) return null;
    return <View style={styles.inlineOverlay}>{viewerBody}</View>;
  }

  return (
    <Modal
      visible={visible}
      transparent={false}
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      {viewerBody}
    </Modal>
  );
}

const styles = StyleSheet.create({
  inlineOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 999,
    backgroundColor: colors.ink,
  },
  root: {
    flex: 1,
    backgroundColor: colors.ink,
    justifyContent: 'space-between',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  topIconBtn: {
    width: 42,
    height: 42,
    borderRadius: radii.pill,
    backgroundColor: statusColors.darkScrim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topPlaceholder: {
    width: 42,
    height: 42,
  },
  counterPill: {
    backgroundColor: statusColors.darkScrim,
    borderRadius: radii.pill,
    paddingVertical: 6,
    paddingHorizontal: 14,
  },
  counterText: {
    color: colors.buttonColor,
    fontSize: typeScale.stepMinus1,
    ...fontStyles.bodyMedium,
    includeFontPadding: false,
  },
  stage: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  gestureFill: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  imageTransformWrap: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullscreenImage: {
    width: '100%',
    height: '100%',
  },
  videoWrap: {
    flex: 1,
    width: '100%',
    position: 'relative',
    backgroundColor: colors.ink,
  },
  videoWebView: {
    flex: 1,
    backgroundColor: colors.ink,
  },
  loaderOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomBar: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.md,
  },
  captionText: {
    color: colors.buttonColor,
    fontSize: typeScale.step0,
    ...fontStyles.body,
    lineHeight: 22,
    textAlign: 'center',
  },
  hintText: {
    color: colors.ink4,
    fontSize: typeScale.stepMinus1,
    ...fontStyles.body,
    textAlign: 'center',
    includeFontPadding: false,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  navBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: radii.pill,
    backgroundColor: statusColors.darkScrim,
    minHeight: 40,
  },
  navBtnDisabled: {
    opacity: 0.35,
  },
  navBtnText: {
    color: colors.buttonColor,
    fontSize: typeScale.stepMinus1,
    ...fontStyles.bodyMedium,
    includeFontPadding: false,
  },
  dotsWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    flex: 1,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.ink4,
  },
  dotActive: {
    width: 16,
    backgroundColor: colors.buttonColor,
  },
});
