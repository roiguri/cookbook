import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Animated, PanResponder, StyleSheet, Text, View } from 'react-native';
import { useSegments } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fontFamilies, radii, shadows, spacing, typeScale, zIndex } from '@/theme';

export type ToastTone = 'success' | 'error' | 'info';

interface ToastState {
  id: number;
  message: string;
  tone: ToastTone;
}

interface ToastContextValue {
  showToast: (message: string, tone?: ToastTone, durationMs?: number) => void;
}

const ToastContext = createContext<ToastContextValue>({
  showToast: () => {},
});

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastIdRef = useRef(0);
  const activeDurationRef = useRef(3200);
  const dismissingRef = useRef(false);

  const opacity = useRef(new Animated.Value(0)).current;
  const translateX = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(0)).current;

  const insets = useSafeAreaInsets();
  const segments = useSegments();
  const isTabRoute = segments[0] === '(tabs)';
  const bottomOffset = isTabRoute
    ? Math.max(insets.bottom, 8) + 58 + 12
    : Math.max(insets.bottom, 16) + 12;

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => clearTimer, [clearTimer]);

  const scheduleAutoDismiss = useCallback(
    (toastId: number, durationMs: number) => {
      clearTimer();
      timerRef.current = setTimeout(() => {
        if (toastIdRef.current !== toastId || dismissingRef.current) return;
        dismissingRef.current = true;
        Animated.parallel([
          Animated.timing(opacity, {
            toValue: 0,
            duration: 200,
            useNativeDriver: true,
          }),
          Animated.timing(translateY, {
            toValue: 12,
            duration: 200,
            useNativeDriver: true,
          }),
        ]).start(() => {
          dismissingRef.current = false;
          if (toastIdRef.current === toastId) {
            setToast(null);
          }
        });
      }, durationMs);
    },
    [clearTimer, opacity, translateY],
  );

  const dismissBySwipe = useCallback(
    (direction: 'down' | 'left' | 'right') => {
      if (dismissingRef.current) return;
      dismissingRef.current = true;
      clearTimer();
      const toastId = toastIdRef.current;

      const animations: Animated.CompositeAnimation[] = [
        Animated.timing(opacity, {
          toValue: 0,
          duration: 160,
          useNativeDriver: true,
        }),
      ];

      if (direction === 'down') {
        animations.push(
          Animated.timing(translateY, {
            toValue: 90,
            duration: 160,
            useNativeDriver: true,
          }),
        );
      } else {
        animations.push(
          Animated.timing(translateX, {
            toValue: direction === 'right' ? 320 : -320,
            duration: 160,
            useNativeDriver: true,
          }),
        );
      }

      Animated.parallel(animations).start(() => {
        dismissingRef.current = false;
        if (toastIdRef.current === toastId) {
          setToast(null);
        }
      });
    },
    [clearTimer, opacity, translateX, translateY],
  );

  const resetPositionAndReschedule = useCallback(() => {
    Animated.parallel([
      Animated.spring(translateX, { toValue: 0, useNativeDriver: true, bounciness: 5 }),
      Animated.spring(translateY, { toValue: 0, useNativeDriver: true, bounciness: 5 }),
      Animated.timing(opacity, { toValue: 1, duration: 140, useNativeDriver: true }),
    ]).start();
    scheduleAutoDismiss(toastIdRef.current, Math.min(activeDurationRef.current, 2200));
  }, [opacity, scheduleAutoDismiss, translateX, translateY]);

  const dismissBySwipeRef = useRef(dismissBySwipe);
  dismissBySwipeRef.current = dismissBySwipe;
  const resetPosRef = useRef(resetPositionAndReschedule);
  resetPosRef.current = resetPositionAndReschedule;
  const clearTimerRef = useRef(clearTimer);
  clearTimerRef.current = clearTimer;

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gs) => Math.abs(gs.dx) > 6 || gs.dy > 6,
      onPanResponderGrant: () => {
        clearTimerRef.current();
      },
      onPanResponderMove: (_, gs) => {
        if (Math.abs(gs.dx) > Math.abs(gs.dy)) {
          translateX.setValue(gs.dx);
          translateY.setValue(0);
          opacity.setValue(Math.max(0.25, 1 - Math.abs(gs.dx) / 180));
        } else if (gs.dy > 0) {
          translateY.setValue(gs.dy);
          translateX.setValue(0);
          opacity.setValue(Math.max(0.25, 1 - gs.dy / 100));
        } else {
          translateY.setValue(Math.max(gs.dy * 0.2, -12));
        }
      },
      onPanResponderRelease: (_, gs) => {
        if (gs.dy > 28 || gs.vy > 0.45) {
          dismissBySwipeRef.current('down');
          return;
        }
        if (Math.abs(gs.dx) > 55 || Math.abs(gs.vx) > 0.55) {
          dismissBySwipeRef.current(gs.dx >= 0 ? 'right' : 'left');
          return;
        }
        resetPosRef.current();
      },
      onPanResponderTerminate: () => {
        resetPosRef.current();
      },
    }),
  ).current;

  const showToast = useCallback(
    (message: string, tone: ToastTone = 'info', durationMs: number = 3200) => {
      clearTimer();
      const nextId = toastIdRef.current + 1;
      toastIdRef.current = nextId;
      activeDurationRef.current = durationMs;
      dismissingRef.current = false;

      opacity.stopAnimation();
      translateX.stopAnimation();
      translateY.stopAnimation();
      opacity.setValue(0);
      translateX.setValue(0);
      translateY.setValue(14);

      setToast({ id: nextId, message, tone });

      Animated.parallel([
        Animated.timing(opacity, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
        Animated.spring(translateY, {
          toValue: 0,
          useNativeDriver: true,
          bounciness: 4,
        }),
      ]).start();

      scheduleAutoDismiss(nextId, durationMs);
    },
    [clearTimer, opacity, scheduleAutoDismiss, translateX, translateY],
  );

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {toast ? (
        <View pointerEvents="box-none" style={[styles.container, { bottom: bottomOffset }]}>
          <Animated.View
            testID="toast-banner"
            {...panResponder.panHandlers}
            style={[
              styles.banner,
              toast.tone === 'success' && styles.success,
              toast.tone === 'error' && styles.error,
              toast.tone === 'info' && styles.info,
              {
                opacity,
                transform: [{ translateX }, { translateY }],
              },
            ]}
          >
            <Text style={styles.text}>{toast.message}</Text>
          </Animated.View>
        </View>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    start: spacing.lg,
    end: spacing.lg,
    zIndex: zIndex.toast,
    alignItems: 'center',
  },
  banner: {
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: radii.md,
    maxWidth: 420,
    width: '100%',
    ...shadows.level3,
  },
  success: {
    backgroundColor: colors.primaryDark,
  },
  error: {
    backgroundColor: colors.secondary,
  },
  info: {
    backgroundColor: colors.ink,
  },
  text: {
    color: colors.buttonColor,
    fontSize: typeScale.step0,
    fontFamily: fontFamilies.bodyMedium,
    textAlign: 'center',
  },
});
