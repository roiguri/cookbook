import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  Easing,
  I18nManager,
  Image,
  type ImageSourcePropType,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { colors, statusColors, zIndex } from '@/theme';
import { IS_DTU_MODE } from '@/services/dtu-health-service';

// Exact constants mirrored from src/lib/easter-egg/games-unlock.js
export const TAP_TARGET = 7;
export const TAP_WINDOW_MS = 2000;
const EFFECTIVE_TAP_WINDOW_MS = IS_DTU_MODE ? 5000 : TAP_WINDOW_MS;
export const UNLOCK_COOLDOWN_MS = 2400;
const UNLOCK_NAV_DELAY_MS = 960;
const UNLOCK_ANIM_DURATION_MS = 2350;
const PARTICLE_BOX_SIZE = 88;
const FLASH_SIZE = 128;

export type UnlockGlowLevel = 0 | 1 | 2 | 3;

export interface SparkleOrigin {
  x: number;
  y: number;
}

interface EasterEggContextValue {
  unlocked: boolean;
  tapCount: number;
  glowLevel: UnlockGlowLevel;
  isSparkling: boolean;
  registerLogoTap: (origin?: SparkleOrigin) => void;
  resetSession: () => void;
}

const EasterEggContext = createContext<EasterEggContextValue>({
  unlocked: false,
  tapCount: 0,
  glowLevel: 0,
  isSparkling: false,
  registerLogoTap: () => {},
  resetSession: () => {},
});

function triggerTapHaptic(tapIndex: number) {
  if (Platform.OS === 'android') {
    // Use Android's native View.performHapticFeedback (USAGE_TOUCH) rather than
    // expo-haptics' low-amplitude (30/255) Vibrator waveforms, which are barely
    // perceptible on Pixel linear actuators.
    let androidType: Haptics.AndroidHaptics;
    if (tapIndex >= TAP_TARGET) {
      androidType = Haptics.AndroidHaptics.Confirm;
    } else if (tapIndex >= 6) {
      androidType = Haptics.AndroidHaptics.Reject;
    } else if (tapIndex >= 5) {
      androidType = Haptics.AndroidHaptics.Long_Press;
    } else if (tapIndex >= 3) {
      androidType = Haptics.AndroidHaptics.Virtual_Key;
    } else if (tapIndex >= 2) {
      androidType = Haptics.AndroidHaptics.Context_Click;
    } else {
      androidType = Haptics.AndroidHaptics.Keyboard_Tap;
    }
    Haptics.performAndroidHapticsAsync(androidType).catch(() => {});
    return;
  }

  if (tapIndex >= TAP_TARGET) {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  } else if (tapIndex >= 6) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
  } else if (tapIndex >= 5) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  } else if (tapIndex >= 3) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  } else {
    Haptics.selectionAsync().catch(() => {});
  }
}

function computeGlowLevel(count: number): UnlockGlowLevel {
  if (count >= 6) return 3;
  if (count >= 5) return 2;
  if (count >= 3) return 1;
  return 0;
}

interface StreamParticleSpec {
  id: number;
  imageIndex: number;
  /** Normalized launch time along the master timeline (0.004..0.42). */
  launchAt: number;
  /** Normalized flight duration from corner until exiting off the bottom (0.48..0.56). */
  flightDur: number;
  /** Target horizontal fraction measured inward from the icon's edge (-0.04..1.06). */
  inwardFrac: number;
  /** True for the high-arc horizontal jet that floods the far top corner before plunging down. */
  isHighArc: boolean;
  /** Initial upward fountain kick in dp before gravity pulls the emblem down. */
  upKick: number;
  /** Peak GPU scale multiplier (all 8 gouache textures stay GPU-cached at 60-120fps). */
  peakScale: number;
  /** Start & exit spin angles in degrees. */
  startDeg: number;
  endDeg: number;
}

// 8 bold, unmistakable single-silhouette gouache food sprites (8 GPU-cached textures total).
/* eslint-disable @typescript-eslint/no-require-imports */
const STREAM_TILE_IMAGES: readonly ImageSourcePropType[] = [
  require('../../assets/games/tiles/burger.png') as ImageSourcePropType,
  require('../../assets/games/tiles/pizza.png') as ImageSourcePropType,
  require('../../assets/games/easter-egg/cupcake.png') as ImageSourcePropType,
  require('../../assets/games/easter-egg/croissant.png') as ImageSourcePropType,
  require('../../assets/games/easter-egg/watermelon.png') as ImageSourcePropType,
  require('../../assets/games/easter-egg/strawberry.png') as ImageSourcePropType,
  require('../../assets/games/easter-egg/cheese.png') as ImageSourcePropType,
  require('../../assets/games/easter-egg/tomato.png') as ImageSourcePropType,
] as const;
/* eslint-enable @typescript-eslint/no-require-imports */

// Deterministic PRNG so the 28-particle fountain is airy, bold, and clearly readable in mid-air.
function buildStreamParticles(): readonly StreamParticleSpec[] {
  let seed = 42197;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };

  const WAVES = 7;
  const PER_WAVE = 4; // 3 main cascade + 1 high-arc far jet = 28 crisp, uncrowded icons
  const specs: StreamParticleSpec[] = [];
  let id = 0;

  for (let wave = 0; wave < WAVES; wave += 1) {
    const waveFrac = wave / (WAVES - 1); // 0..1
    const isCoreWall = wave >= 1 && wave <= 5;

    for (let slot = 0; slot < PER_WAVE; slot += 1) {
      const isHighArc = slot === 3;
      const inwardFrac = isHighArc
        ? Math.max(0.62, Math.min(0.98, 0.72 + (rand() - 0.5) * 0.28))
        : Math.max(0.06, Math.min(0.72, ((slot + 0.5) / 3) * 0.68 + (rand() - 0.5) * 0.14));

      const launchJitter = rand() * 0.025;
      const launchAt = Math.max(0.005, Math.min(0.36, waveFrac * 0.34 + launchJitter));
      const flightDur = 0.56 + rand() * 0.08;

      const imageIndex = id % STREAM_TILE_IMAGES.length;

      // Larger, readable scale (~92..118dp) with gentle tilt so every food is unmistakable
      const peakScale = isCoreWall ? 1.08 + rand() * 0.26 : 0.94 + rand() * 0.2;

      const spinDir = id % 2 === 0 ? 1 : -1;
      const startDeg = Math.round((rand() - 0.5) * 20);
      const endDeg = startDeg + spinDir * Math.round(14 + rand() * 16);

      specs.push({
        id,
        imageIndex,
        launchAt,
        flightDur,
        inwardFrac,
        isHighArc,
        upKick: isHighArc ? Math.round(40 + rand() * 36) : Math.round(22 + rand() * 32),
        peakScale,
        startDeg,
        endDeg,
      });
      id += 1;
    }
  }

  return specs;
}

const STREAM_PARTICLES: readonly StreamParticleSpec[] = buildStreamParticles();

function UnlockEmojiStreamOverlay({
  active,
  origin,
}: {
  active: boolean;
  origin: SparkleOrigin | null;
}) {
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!active) {
      progress.setValue(0);
      return;
    }

    progress.setValue(0);
    let anim: Animated.CompositeAnimation | null = null;
    let raf2 = 0;

    // Wait 2 frames so the 56 views & 8 cached emoji glyphs finish initial mount/rasterization
    // before frame 0 of the native-driver clock begins (eliminates cold-start jump).
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        anim = Animated.timing(progress, {
          toValue: 1,
          duration: UNLOCK_ANIM_DURATION_MS,
          easing: Easing.linear,
          useNativeDriver: true,
        });
        anim.start();
      });
    });

    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      anim?.stop();
    };
  }, [active, progress]);

  if (!active) return null;

  const resolvedX = origin ? origin.x : windowWidth * (I18nManager.isRTL ? 0.88 : 0.12);
  const resolvedY = origin ? origin.y : 72;
  const onRightHalf = resolvedX > windowWidth / 2;

  // Position every fixed-size 84x84 particle box directly inside the full-screen overlay
  // (avoids Android 0x0 parent clipping/re-layout glitches).
  const baseTop = resolvedY - PARTICLE_BOX_SIZE / 2;
  const baseStart =
    (I18nManager.isRTL ? windowWidth - resolvedX : resolvedX) - PARTICLE_BOX_SIZE / 2;
  const fallDistance = windowHeight - resolvedY + 170;

  const flashTop = resolvedY - FLASH_SIZE / 2;
  const flashStart = (I18nManager.isRTL ? windowWidth - resolvedX : resolvedX) - FLASH_SIZE / 2;
  const flashScale = progress.interpolate({
    inputRange: [0, 0.08, 0.28, 1],
    outputRange: [0.2, 2.2, 3.6, 3.6],
    extrapolate: 'clamp',
  });
  const flashOpacity = progress.interpolate({
    inputRange: [0, 0.06, 0.26, 1],
    outputRange: [0, 0.55, 0, 0],
    extrapolate: 'clamp',
  });

  return (
    <View pointerEvents="none" style={styles.overlay}>
      <Animated.View
        style={[
          styles.unlockFlash,
          {
            top: flashTop,
            start: flashStart,
            opacity: flashOpacity,
            transform: [{ scale: flashScale }],
          },
        ]}
      />
      {STREAM_PARTICLES.map((spec) => {
        const targetX = onRightHalf
          ? windowWidth * (1 - spec.inwardFrac)
          : windowWidth * spec.inwardFrac;
        const dx = targetX - resolvedX;

        const t0 = spec.launchAt;
        const t1 = t0 + spec.flightDur * 0.14;
        const t2 = t0 + spec.flightDur * 0.42;
        const t3 = t0 + spec.flightDur * 0.72;
        const t4 = Math.min(0.99, t0 + spec.flightDur);

        // Dual-stream parabolic fountain:
        // - High-arc jet shoots fast horizontally across the top edge to fill the far top corner
        // - Main cascade fans outward & plunges smoothly across the center and near side
        const translateX = progress.interpolate({
          inputRange: [0, t0, t1, t2, t3, t4, 1],
          outputRange: spec.isHighArc
            ? [0, 0, dx * 0.52, dx * 0.92, dx * 1.02, dx * 1.06, dx * 1.06]
            : [0, 0, dx * 0.3, dx * 0.74, dx * 0.96, dx * 1.04, dx * 1.04],
          extrapolate: 'clamp',
        });
        const translateY = progress.interpolate({
          inputRange: [0, t0, t1, t2, t3, t4, 1],
          outputRange: spec.isHighArc
            ? [
                0,
                0,
                -spec.upKick,
                fallDistance * 0.06,
                fallDistance * 0.46,
                fallDistance,
                fallDistance,
              ]
            : [
                0,
                0,
                -spec.upKick,
                fallDistance * 0.24,
                fallDistance * 0.6,
                fallDistance,
                fallDistance,
              ],
          extrapolate: 'clamp',
        });
        const scale = progress.interpolate({
          inputRange: [0, t0, t1, t2, t4, 1],
          outputRange: [
            0.2,
            0.2,
            spec.peakScale * 0.85,
            spec.peakScale,
            spec.peakScale * 0.85,
            spec.peakScale * 0.85,
          ],
          extrapolate: 'clamp',
        });
        const opacity = progress.interpolate({
          inputRange: [0, t0, t0 + 0.025, t4 - 0.02, t4, 1],
          outputRange: [0, 0, 1, 1, 0, 0],
          extrapolate: 'clamp',
        });
        const rotate = progress.interpolate({
          inputRange: [0, t0, t4, 1],
          outputRange: [
            `${spec.startDeg}deg`,
            `${spec.startDeg}deg`,
            `${spec.endDeg}deg`,
            `${spec.endDeg}deg`,
          ],
          extrapolate: 'clamp',
        });

        return (
          <Animated.View
            key={spec.id}
            collapsable={false}
            renderToHardwareTextureAndroid
            style={[
              styles.confettiItem,
              {
                top: baseTop,
                start: baseStart,
                opacity,
                transform: [{ translateX }, { translateY }, { scale }, { rotate }],
              },
            ]}
          >
            <Image
              source={STREAM_TILE_IMAGES[spec.imageIndex]}
              style={styles.confettiImage}
              resizeMode="contain"
              accessibilityIgnoresInvertColors
            />
          </Animated.View>
        );
      })}
    </View>
  );
}

export function EasterEggProvider({ children }: { children: React.ReactNode }) {
  const [unlocked, setUnlocked] = useState(false);
  const [tapCount, setTapCount] = useState(0);
  const [glowLevel, setGlowLevel] = useState<UnlockGlowLevel>(0);
  const [isSparkling, setIsSparkling] = useState(false);
  const [sparkleOrigin, setSparkleOrigin] = useState<SparkleOrigin | null>(null);

  const tapCountRef = useRef(0);
  const lastTapAtRef = useRef(0);
  const cooldownUntilRef = useRef(0);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sparkleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearResetTimer = useCallback(() => {
    if (resetTimerRef.current) {
      clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
  }, []);

  const clearAllTimers = useCallback(() => {
    clearResetTimer();
    if (navTimerRef.current) {
      clearTimeout(navTimerRef.current);
      navTimerRef.current = null;
    }
    if (sparkleTimerRef.current) {
      clearTimeout(sparkleTimerRef.current);
      sparkleTimerRef.current = null;
    }
  }, [clearResetTimer]);

  useEffect(() => {
    return () => {
      clearAllTimers();
    };
  }, [clearAllTimers]);

  const registerLogoTap = useCallback(
    (origin?: SparkleOrigin) => {
      const now = Date.now();

      // Suppress stray 8th+ taps while the unlock reveal & navigation are in flight
      if (now < cooldownUntilRef.current) {
        return;
      }

      if (lastTapAtRef.current > 0 && now - lastTapAtRef.current > EFFECTIVE_TAP_WINDOW_MS) {
        tapCountRef.current = 0;
      }

      lastTapAtRef.current = now;
      tapCountRef.current += 1;

      const nextCount = tapCountRef.current;
      const nextGlow = computeGlowLevel(nextCount);

      clearResetTimer();
      resetTimerRef.current = setTimeout(() => {
        tapCountRef.current = 0;
        lastTapAtRef.current = 0;
        setTapCount(0);
        setGlowLevel(0);
        resetTimerRef.current = null;
      }, EFFECTIVE_TAP_WINDOW_MS);

      if (nextCount < TAP_TARGET) {
        setTapCount(nextCount);
        setGlowLevel(nextGlow);
        triggerTapHaptic(nextCount);
        return;
      }

      // 7th tap within TAP_WINDOW_MS -> unlock secret arcade!
      clearResetTimer();
      tapCountRef.current = 0;
      lastTapAtRef.current = 0;
      cooldownUntilRef.current = now + UNLOCK_COOLDOWN_MS;

      setTapCount(TAP_TARGET);
      setGlowLevel(3);
      setUnlocked(true);
      setSparkleOrigin(origin ?? null);
      setIsSparkling(true);

      triggerTapHaptic(TAP_TARGET);

      if (sparkleTimerRef.current) {
        clearTimeout(sparkleTimerRef.current);
      }
      sparkleTimerRef.current = setTimeout(() => {
        setIsSparkling(false);
        setTapCount(0);
        setGlowLevel(0);
        sparkleTimerRef.current = null;
      }, UNLOCK_ANIM_DURATION_MS + 120);

      if (navTimerRef.current) {
        clearTimeout(navTimerRef.current);
      }
      navTimerRef.current = setTimeout(() => {
        navTimerRef.current = null;
        setTapCount(0);
        setGlowLevel(0);
        router.push('/games');
      }, UNLOCK_NAV_DELAY_MS);
    },
    [clearResetTimer],
  );

  const resetSession = useCallback(() => {
    clearAllTimers();
    tapCountRef.current = 0;
    lastTapAtRef.current = 0;
    cooldownUntilRef.current = 0;
    setTapCount(0);
    setGlowLevel(0);
    setUnlocked(false);
    setIsSparkling(false);
  }, [clearAllTimers]);

  const value = useMemo<EasterEggContextValue>(
    () => ({
      unlocked,
      tapCount,
      glowLevel,
      isSparkling,
      registerLogoTap,
      resetSession,
    }),
    [glowLevel, isSparkling, registerLogoTap, resetSession, tapCount, unlocked],
  );

  return (
    <EasterEggContext.Provider value={value}>
      {children}
      <UnlockEmojiStreamOverlay active={isSparkling} origin={sparkleOrigin} />
    </EasterEggContext.Provider>
  );
}

export function useEasterEgg() {
  return useContext(EasterEggContext);
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: zIndex.fullscreen,
    overflow: 'hidden',
  },
  unlockFlash: {
    position: 'absolute',
    width: FLASH_SIZE,
    height: FLASH_SIZE,
    borderRadius: FLASH_SIZE / 2,
    backgroundColor: statusColors.pendingBg,
    borderWidth: 3,
    borderColor: colors.caution,
  },
  confettiItem: {
    position: 'absolute',
    width: PARTICLE_BOX_SIZE,
    height: PARTICLE_BOX_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confettiImage: {
    width: PARTICLE_BOX_SIZE - 8,
    height: PARTICLE_BOX_SIZE - 8,
  },
});
