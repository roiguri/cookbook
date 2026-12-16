import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, NativeEventEmitter, NativeModules, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';

export type CookTimerStatus = 'running' | 'paused' | 'ringing';

export type CookTimerSoundId =
  'oven_ding' | 'kitchen_marimba' | 'retro_egg_timer' | 'ceramic_chime' | 'system';

export interface CookTimerSoundOption {
  id: CookTimerSoundId;
  label: string;
  subtitle: string;
}

export const COOK_TIMER_SOUNDS: ReadonlyArray<CookTimerSoundOption> = [
  { id: 'oven_ding', label: 'פעמון תנור קלאסי', subtitle: 'דינג כפול וברור למטבח' },
  { id: 'kitchen_marimba', label: 'מרימבה עדינה', subtitle: 'רצף עץ נעים ורגוע' },
  { id: 'retro_egg_timer', label: 'טיימר ביצה רטרו', subtitle: 'צלצול קפיץ קלאסי' },
  { id: 'ceramic_chime', label: 'צליל קרמיקה', subtitle: 'נקישה עדינה למטבח שקט' },
  { id: 'system', label: 'צליל המערכת', subtitle: 'צליל השעון של הטלפון' },
];

export interface CookTimer {
  id: string;
  label: string;
  recipeId: string;
  recipeName: string;
  stepIndex: number;
  initialDurationMs: number;
  remainingMs: number;
  endEpochMs: number;
  status: CookTimerStatus;
  createdAt: number;
}

export interface StartCookTimerInput {
  label?: string;
  recipeId?: string;
  recipeName?: string;
  stepIndex?: number;
  durationSeconds: number;
}

interface NativeCookTimerBridge {
  getTimers(): Promise<string>;
  startTimer(
    id: string,
    label: string,
    recipeId: string,
    recipeName: string,
    stepIndex: number,
    durationMs: number,
  ): Promise<string>;
  pauseTimer(id: string): Promise<string>;
  resumeTimer(id: string): Promise<string>;
  addOneMinute(id: string): Promise<string>;
  triggerExpired(id: string): Promise<string>;
  dismissTimer(id: string): Promise<string>;
  getSoundId?(): Promise<string>;
  setSoundId?(soundId: string): Promise<string>;
  previewSound?(soundId: string): Promise<boolean>;
  stopPreview?(): Promise<boolean>;
}

const STORAGE_KEY = 'cookbook_cook_timers_fallback_v1';

const nativeBridge: NativeCookTimerBridge | null =
  Platform.OS === 'android' && NativeModules.CookTimerBridge
    ? (NativeModules.CookTimerBridge as NativeCookTimerBridge)
    : null;

function parseTimersJson(raw: string | null | undefined): CookTimer[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CookTimer =>
        Boolean(item) && typeof item.id === 'string' && item.id.length > 0,
    );
  } catch {
    return [];
  }
}

export function getTimerRemainingMs(timer: CookTimer, nowMs: number): number {
  if (timer.status === 'ringing') return 0;
  if (timer.status === 'paused') return Math.max(0, timer.remainingMs);
  return Math.max(0, timer.endEpochMs - nowMs);
}

interface CookTimerContextValue {
  timers: CookTimer[];
  nowMs: number;
  sheetOpen: boolean;
  soundId: CookTimerSoundId;
  openSheet: () => void;
  closeSheet: () => void;
  setSoundId: (soundId: CookTimerSoundId) => Promise<void>;
  previewSound: (soundId: CookTimerSoundId) => Promise<void>;
  stopPreview: () => void;
  startTimer: (input: StartCookTimerInput) => Promise<void>;
  pauseTimer: (id: string) => Promise<void>;
  resumeTimer: (id: string) => Promise<void>;
  addOneMinute: (id: string) => Promise<void>;
  dismissTimer: (id: string) => Promise<void>;
  findActiveStepTimer: (
    recipeId: string,
    stepIndex: number,
    durationSeconds: number,
  ) => CookTimer | undefined;
}

const CookTimerContext = createContext<CookTimerContextValue | null>(null);

export function CookTimerProvider({ children }: { children: React.ReactNode }) {
  const [timers, setTimers] = useState<CookTimer[]>([]);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [sheetOpen, setSheetOpen] = useState(false);
  const [soundId, setSoundIdState] = useState<CookTimerSoundId>('oven_ding');

  useEffect(() => {
    if (nativeBridge?.getSoundId) {
      nativeBridge
        .getSoundId()
        .then((saved) => {
          if (COOK_TIMER_SOUNDS.some((s) => s.id === saved)) {
            setSoundIdState(saved as CookTimerSoundId);
          }
        })
        .catch(() => {});
    }
  }, []);
  const notifIdsRef = useRef<Map<string, string>>(new Map());
  const triggeredIdsRef = useRef<Set<string>>(new Set());

  const persistFallback = useCallback(async (next: CookTimer[]) => {
    try {
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors in restricted environments
    }
  }, []);

  const scheduleFallbackNotification = useCallback(async (timer: CookTimer) => {
    if (nativeBridge) return;
    try {
      const existing = notifIdsRef.current.get(timer.id);
      if (existing) {
        await Notifications.cancelScheduledNotificationAsync(existing).catch(() => {});
      }
      const seconds = Math.max(1, Math.ceil((timer.endEpochMs - Date.now()) / 1000));
      const notifId = await Notifications.scheduleNotificationAsync({
        content: {
          title: timer.label || 'הטיימר הסתיים!',
          body: timer.recipeName ? `הזמן נגמר · ${timer.recipeName}` : 'הזמן נגמר!',
          sound: true,
          data: timer.recipeId ? { recipeId: timer.recipeId } : {},
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
          seconds,
        },
      });
      notifIdsRef.current.set(timer.id, notifId);
    } catch {
      // Notifications may be denied or unsupported in emulator/web
    }
  }, []);

  const cancelFallbackNotification = useCallback(async (timerId: string) => {
    if (nativeBridge) return;
    const existing = notifIdsRef.current.get(timerId);
    if (existing) {
      notifIdsRef.current.delete(timerId);
      await Notifications.cancelScheduledNotificationAsync(existing).catch(() => {});
    }
  }, []);

  const refreshFromStore = useCallback(async () => {
    if (nativeBridge) {
      try {
        const raw = await nativeBridge.getTimers();
        setTimers(parseTimersJson(raw));
        setNowMs(Date.now());
      } catch {
        // Ignore bridge read error
      }
      return;
    }
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      const loaded = parseTimersJson(raw);
      const now = Date.now();
      const reconciled = loaded.map((t) =>
        t.status === 'running' && t.endEpochMs <= now
          ? { ...t, status: 'ringing' as const, remainingMs: 0 }
          : t,
      );
      setTimers(reconciled);
      setNowMs(now);
    } catch {
      // Ignore storage read error
    }
  }, []);

  // Hydrate on mount + subscribe to native shade-action events + foreground sync
  useEffect(() => {
    void refreshFromStore();

    let nativeSub: { remove: () => void } | null = null;
    if (nativeBridge && NativeModules.CookTimerBridge) {
      const emitter = new NativeEventEmitter(NativeModules.CookTimerBridge);
      nativeSub = emitter.addListener('CookTimerChanged', (raw: string) => {
        setTimers(parseTimersJson(raw));
        setNowMs(Date.now());
      });
    }

    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void refreshFromStore();
      }
    });

    return () => {
      nativeSub?.remove();
      appSub.remove();
    };
  }, [refreshFromStore]);

  // Live 500ms ticker ONLY while at least one timer is running or ringing
  const hasTicking = useMemo(
    () => timers.some((t) => t.status === 'running' || t.status === 'ringing'),
    [timers],
  );

  useEffect(() => {
    if (!hasTicking) return;
    const id = setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      if (nativeBridge) {
        for (const t of timers) {
          if (
            t.status === 'running' &&
            t.endEpochMs > 0 &&
            t.endEpochMs <= now &&
            !triggeredIdsRef.current.has(t.id)
          ) {
            triggeredIdsRef.current.add(t.id);
            nativeBridge
              .triggerExpired(t.id)
              .then((raw) => setTimers(parseTimersJson(raw)))
              .catch(() => {});
          }
        }
      } else {
        setTimers((prev) => {
          let changed = false;
          const next = prev.map((t) => {
            if (t.status === 'running' && t.endEpochMs <= now) {
              changed = true;
              return { ...t, status: 'ringing' as const, remainingMs: 0 };
            }
            return t;
          });
          if (changed) {
            void persistFallback(next);
            return next;
          }
          return prev;
        });
      }
    }, 500);
    return () => clearInterval(id);
  }, [hasTicking, persistFallback, timers]);

  const startTimer = useCallback(
    async (input: StartCookTimerInput) => {
      const durationMs = Math.max(1000, Math.round(input.durationSeconds * 1000));
      const id = `ct-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const stepIndex = typeof input.stepIndex === 'number' ? input.stepIndex : -1;
      const label =
        (input.label || '').trim() || (stepIndex >= 0 ? `שלב ${stepIndex + 1}` : 'טיימר בישול');
      const recipeId = (input.recipeId || '').trim();
      const recipeName = (input.recipeName || '').trim();

      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

      if (nativeBridge) {
        try {
          const raw = await nativeBridge.startTimer(
            id,
            label,
            recipeId,
            recipeName,
            stepIndex,
            durationMs,
          );
          setTimers(parseTimersJson(raw));
          setNowMs(Date.now());
          return;
        } catch {
          // Fall through to JS fallback if native call fails
        }
      }

      const now = Date.now();
      const record: CookTimer = {
        id,
        label,
        recipeId,
        recipeName,
        stepIndex,
        initialDurationMs: durationMs,
        remainingMs: durationMs,
        endEpochMs: now + durationMs,
        status: 'running',
        createdAt: now,
      };
      setTimers((prev) => {
        const next = [...prev, record];
        void persistFallback(next);
        return next;
      });
      setNowMs(now);
      void scheduleFallbackNotification(record);
    },
    [persistFallback, scheduleFallbackNotification],
  );

  const pauseTimer = useCallback(
    async (id: string) => {
      Haptics.selectionAsync().catch(() => {});
      if (nativeBridge) {
        try {
          const raw = await nativeBridge.pauseTimer(id);
          setTimers(parseTimersJson(raw));
          setNowMs(Date.now());
          return;
        } catch {
          // fallback
        }
      }
      const now = Date.now();
      setTimers((prev) => {
        const next = prev.map((t) =>
          t.id === id && t.status === 'running'
            ? {
                ...t,
                status: 'paused' as const,
                remainingMs: Math.max(0, t.endEpochMs - now),
                endEpochMs: 0,
              }
            : t,
        );
        void persistFallback(next);
        return next;
      });
      void cancelFallbackNotification(id);
    },
    [cancelFallbackNotification, persistFallback],
  );

  const resumeTimer = useCallback(
    async (id: string) => {
      Haptics.selectionAsync().catch(() => {});
      if (nativeBridge) {
        try {
          const raw = await nativeBridge.resumeTimer(id);
          setTimers(parseTimersJson(raw));
          setNowMs(Date.now());
          return;
        } catch {
          // fallback
        }
      }
      const now = Date.now();
      let resumed: CookTimer | null = null;
      setTimers((prev) => {
        const next = prev.map((t) => {
          if (t.id === id && t.status === 'paused' && t.remainingMs > 0) {
            resumed = { ...t, status: 'running', endEpochMs: now + t.remainingMs };
            return resumed;
          }
          return t;
        });
        void persistFallback(next);
        return next;
      });
      setNowMs(now);
      if (resumed) void scheduleFallbackNotification(resumed);
    },
    [persistFallback, scheduleFallbackNotification],
  );

  const addOneMinute = useCallback(
    async (id: string) => {
      Haptics.selectionAsync().catch(() => {});
      if (nativeBridge) {
        try {
          const raw = await nativeBridge.addOneMinute(id);
          setTimers(parseTimersJson(raw));
          setNowMs(Date.now());
          return;
        } catch {
          // fallback
        }
      }
      const now = Date.now();
      let rescheduled: CookTimer | null = null;
      setTimers((prev) => {
        const next = prev.map((t) => {
          if (t.id !== id) return t;
          if (t.status === 'running') {
            const newEnd = Math.max(t.endEpochMs, now) + 60_000;
            rescheduled = {
              ...t,
              initialDurationMs: t.initialDurationMs + 60_000,
              remainingMs: newEnd - now,
              endEpochMs: newEnd,
            };
            return rescheduled;
          }
          if (t.status === 'paused') {
            return {
              ...t,
              initialDurationMs: t.initialDurationMs + 60_000,
              remainingMs: t.remainingMs + 60_000,
            };
          }
          rescheduled = {
            ...t,
            status: 'running',
            initialDurationMs: t.initialDurationMs + 60_000,
            remainingMs: 60_000,
            endEpochMs: now + 60_000,
          };
          return rescheduled;
        });
        void persistFallback(next);
        return next;
      });
      setNowMs(now);
      if (rescheduled) void scheduleFallbackNotification(rescheduled);
    },
    [persistFallback, scheduleFallbackNotification],
  );

  const dismissTimer = useCallback(
    async (id: string) => {
      Haptics.selectionAsync().catch(() => {});
      if (nativeBridge) {
        try {
          const raw = await nativeBridge.dismissTimer(id);
          setTimers(parseTimersJson(raw));
          setNowMs(Date.now());
          return;
        } catch {
          // fallback
        }
      }
      setTimers((prev) => {
        const next = prev.filter((t) => t.id !== id);
        void persistFallback(next);
        return next;
      });
      void cancelFallbackNotification(id);
    },
    [cancelFallbackNotification, persistFallback],
  );

  const findActiveStepTimer = useCallback(
    (recipeId: string, stepIndex: number, durationSeconds: number) => {
      const targetMs = Math.round(durationSeconds * 1000);
      return timers.find(
        (t) =>
          t.recipeId === recipeId &&
          t.stepIndex === stepIndex &&
          Math.abs(t.initialDurationMs - targetMs) < 60_000 &&
          (t.status === 'running' || t.status === 'paused'),
      );
    },
    [timers],
  );

  const openSheet = useCallback(() => setSheetOpen(true), []);
  const closeSheet = useCallback(() => {
    nativeBridge?.stopPreview?.().catch(() => {});
    setSheetOpen(false);
  }, []);

  const setSoundId = useCallback(async (nextId: CookTimerSoundId) => {
    setSoundIdState(nextId);
    if (nativeBridge?.setSoundId) {
      try {
        await nativeBridge.setSoundId(nextId);
      } catch {
        // Keep optimistic selection
      }
    }
  }, []);

  const previewSound = useCallback(async (targetId: CookTimerSoundId) => {
    if (nativeBridge?.previewSound) {
      try {
        await nativeBridge.previewSound(targetId);
      } catch {
        // Ignore preview error
      }
    }
  }, []);

  const stopPreview = useCallback(() => {
    nativeBridge?.stopPreview?.().catch(() => {});
  }, []);

  const value = useMemo<CookTimerContextValue>(
    () => ({
      timers,
      nowMs,
      sheetOpen,
      soundId,
      openSheet,
      closeSheet,
      setSoundId,
      previewSound,
      stopPreview,
      startTimer,
      pauseTimer,
      resumeTimer,
      addOneMinute,
      dismissTimer,
      findActiveStepTimer,
    }),
    [
      timers,
      nowMs,
      sheetOpen,
      soundId,
      openSheet,
      closeSheet,
      setSoundId,
      previewSound,
      stopPreview,
      startTimer,
      pauseTimer,
      resumeTimer,
      addOneMinute,
      dismissTimer,
      findActiveStepTimer,
    ],
  );

  return <CookTimerContext.Provider value={value}>{children}</CookTimerContext.Provider>;
}

export function useCookTimers(): CookTimerContextValue {
  const ctx = useContext(CookTimerContext);
  if (!ctx) {
    throw new Error('useCookTimers must be used inside CookTimerProvider');
  }
  return ctx;
}
