import { useCallback, useEffect, useRef } from 'react';
import type { LayoutChangeEvent, ScrollView } from 'react-native';

/**
 * Reusable auto-center scroll hook for horizontal RTL/LTR `HorizontalFadeScroll` strips.
 * Tracks viewport width, content width, and per-item layouts so the active key smoothly
 * centers in view on mount, deep-links, or selection changes.
 */
export function useHorizontalAutoCenter(activeKey: string | null | undefined, enabled = true) {
  const scrollRef = useRef<ScrollView>(null);
  const itemLayoutsRef = useRef<Record<string, { x: number; width: number }>>({});
  const viewportWidthRef = useRef(0);
  const contentWidthRef = useRef(0);

  const scrollToKey = useCallback((key: string | null | undefined, animated = true) => {
    if (!key) return;
    const layout = itemLayoutsRef.current[key];
    const viewportW = viewportWidthRef.current;
    const contentW = contentWidthRef.current;
    if (!layout || viewportW <= 0 || contentW <= viewportW) return;
    const maxScroll = Math.max(0, contentW - viewportW);
    const targetX = Math.max(0, Math.min(maxScroll, layout.x - (viewportW - layout.width) / 2));
    scrollRef.current?.scrollTo({ x: targetX, animated });
  }, []);

  useEffect(() => {
    if (!enabled || !activeKey) return;
    const timer = setTimeout(() => {
      scrollToKey(activeKey, true);
    }, 60);
    return () => clearTimeout(timer);
  }, [enabled, activeKey, scrollToKey]);

  const onScrollLayout = useCallback(
    (e: LayoutChangeEvent) => {
      viewportWidthRef.current = e.nativeEvent.layout.width;
      if (enabled) scrollToKey(activeKey, false);
    },
    [enabled, activeKey, scrollToKey],
  );

  const onContentSizeChange = useCallback(
    (w: number) => {
      contentWidthRef.current = w;
      if (enabled) scrollToKey(activeKey, false);
    },
    [enabled, activeKey, scrollToKey],
  );

  const onItemLayout = useCallback(
    (key: string, e: LayoutChangeEvent) => {
      itemLayoutsRef.current[key] = {
        x: e.nativeEvent.layout.x,
        width: e.nativeEvent.layout.width,
      };
      if (enabled && activeKey === key) {
        scrollToKey(key, false);
      }
    },
    [enabled, activeKey, scrollToKey],
  );

  return {
    scrollRef,
    onScrollLayout,
    onContentSizeChange,
    onItemLayout,
    scrollToKey,
  };
}
