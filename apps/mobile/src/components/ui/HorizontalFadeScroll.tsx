import React, { forwardRef, useCallback, useId, useState } from 'react';
import {
  I18nManager,
  PixelRatio,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { colors } from '@/theme';

export interface HorizontalFadeScrollProps extends Omit<ScrollViewProps, 'horizontal'> {
  /** Fade width in density-independent pixels (default 28dp). */
  fadeWidth?: number;
  /** Background color to fade into on iOS (Android uses true native alpha fading). */
  fadeColor?: string;
  /** Style applied to the outer container wrapper. */
  containerStyle?: StyleProp<ViewStyle>;
}

const EDGE_THRESHOLD = 4;

/**
 * Horizontal ScrollView with smooth scroll-affordance edge fades:
 * - Android: uses native GPU `fadingEdgeLength` (true alpha fade, automatic RTL & overflow handling, zero JS overhead).
 * - iOS: renders non-interactive SVG gradient edge overlays based on overflow & scroll offset.
 */
export const HorizontalFadeScroll = forwardRef<ScrollView, HorizontalFadeScrollProps>(
  function HorizontalFadeScroll(
    {
      fadeWidth = 28,
      fadeColor = colors.surface0,
      containerStyle,
      style,
      children,
      onScroll,
      onLayout,
      onContentSizeChange,
      showsHorizontalScrollIndicator = false,
      ...rest
    },
    ref,
  ) {
    const gradId = useId();
    const [layoutWidth, setLayoutWidth] = useState(0);
    const [contentWidth, setContentWidth] = useState(0);
    const [scrollX, setScrollX] = useState<number | null>(null);

    const handleLayout = useCallback<NonNullable<ScrollViewProps['onLayout']>>(
      (e) => {
        setLayoutWidth(e.nativeEvent.layout.width);
        onLayout?.(e);
      },
      [onLayout],
    );

    const handleContentSizeChange = useCallback<
      NonNullable<ScrollViewProps['onContentSizeChange']>
    >(
      (w, h) => {
        setContentWidth(w);
        onContentSizeChange?.(w, h);
      },
      [onContentSizeChange],
    );

    const handleScroll = useCallback(
      (e: NativeSyntheticEvent<NativeScrollEvent>) => {
        setScrollX(e.nativeEvent.contentOffset.x);
        onScroll?.(e);
      },
      [onScroll],
    );

    if (Platform.OS === 'android') {
      const fadingPx = Math.round(PixelRatio.get() * fadeWidth);
      return (
        <View style={containerStyle}>
          <ScrollView
            ref={ref}
            horizontal
            showsHorizontalScrollIndicator={showsHorizontalScrollIndicator}
            fadingEdgeLength={fadingPx}
            onLayout={onLayout}
            onContentSizeChange={onContentSizeChange}
            onScroll={onScroll}
            style={style}
            {...rest}
          >
            {children}
          </ScrollView>
        </View>
      );
    }

    // iOS fallback using SVG linear gradients
    const maxScroll = Math.max(0, contentWidth - layoutWidth);
    const canScroll = maxScroll > EDGE_THRESHOLD;
    const effectiveX = scrollX ?? 0;
    const showStartFade = canScroll && effectiveX > EDGE_THRESHOLD;
    const showEndFade = canScroll && effectiveX < maxScroll - EDGE_THRESHOLD;
    const isRtl = I18nManager.isRTL;
    const showLeftFade = isRtl ? showEndFade : showStartFade;
    const showRightFade = isRtl ? showStartFade : showEndFade;

    return (
      <View style={[styles.iosWrap, containerStyle]}>
        <ScrollView
          ref={ref}
          horizontal
          showsHorizontalScrollIndicator={showsHorizontalScrollIndicator}
          scrollEventThrottle={16}
          onLayout={handleLayout}
          onContentSizeChange={handleContentSizeChange}
          onScroll={handleScroll}
          style={style}
          {...rest}
        >
          {children}
        </ScrollView>

        <View pointerEvents="none" style={styles.fadeOverlayLtr}>
          {showLeftFade ? (
            <View
              pointerEvents="none"
              style={[styles.fadeEdge, styles.fadeLeft, { width: fadeWidth }]}
            >
              <Svg width="100%" height="100%">
                <Defs>
                  <LinearGradient id={`${gradId}-l`} x1="0%" y1="0%" x2="100%" y2="0%">
                    <Stop offset="0%" stopColor={fadeColor} stopOpacity={1} />
                    <Stop offset="100%" stopColor={fadeColor} stopOpacity={0} />
                  </LinearGradient>
                </Defs>
                <Rect width="100%" height="100%" fill={`url(#${gradId}-l)`} />
              </Svg>
            </View>
          ) : null}

          {showRightFade ? (
            <View
              pointerEvents="none"
              style={[styles.fadeEdge, styles.fadeRight, { width: fadeWidth }]}
            >
              <Svg width="100%" height="100%">
                <Defs>
                  <LinearGradient id={`${gradId}-r`} x1="0%" y1="0%" x2="100%" y2="0%">
                    <Stop offset="0%" stopColor={fadeColor} stopOpacity={0} />
                    <Stop offset="100%" stopColor={fadeColor} stopOpacity={1} />
                  </LinearGradient>
                </Defs>
                <Rect width="100%" height="100%" fill={`url(#${gradId}-r)`} />
              </Svg>
            </View>
          ) : null}
        </View>
      </View>
    );
  },
);

const styles = StyleSheet.create({
  iosWrap: {
    position: 'relative',
  },
  fadeOverlayLtr: {
    ...StyleSheet.absoluteFillObject,
    direction: 'ltr',
  },
  fadeEdge: {
    position: 'absolute',
    top: 0,
    bottom: 0,
  },
  fadeLeft: {
    left: 0,
  },
  fadeRight: {
    right: 0,
  },
});
