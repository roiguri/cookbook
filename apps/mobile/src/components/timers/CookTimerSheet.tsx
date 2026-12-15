import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { formatTimerCountdown } from '@cookbook/core/recipe-utils/step-timers';
import {
  COOK_TIMER_SOUNDS,
  getTimerRemainingMs,
  useCookTimers,
  type CookTimerSoundId,
} from '@/context/CookTimerContext';
import { ModalSheet, PressableScale } from '@/components/ui';
import { colors, fontStyles, radii, spacing } from '@/theme';

const QUICK_PRESETS_MIN = [3, 5, 10, 15, 30] as const;
const WHEEL_ITEM_HEIGHT = 38;
const WHEEL_VISIBLE_ROWS = 3;
const WHEEL_HEIGHT = WHEEL_ITEM_HEIGHT * WHEEL_VISIBLE_ROWS;

interface WheelColumnProps {
  unitLabel: string;
  maxValue: number;
  selectedValue: number;
  onSelect: (value: number) => void;
  testID: string;
}

function DurationWheelColumn({
  unitLabel,
  maxValue,
  selectedValue,
  onSelect,
  testID,
}: WheelColumnProps) {
  const scrollRef = useRef<ScrollView>(null);
  const lastReportedRef = useRef(selectedValue);
  const isMomentumRef = useRef(false);
  const [editing, setEditing] = useState(false);
  const [draftText, setDraftText] = useState('');
  const values = React.useMemo(() => Array.from({ length: maxValue + 1 }, (_, i) => i), [maxValue]);

  useEffect(() => {
    if (!editing) {
      scrollRef.current?.scrollTo({ y: selectedValue * WHEEL_ITEM_HEIGHT, animated: false });
    }
    lastReportedRef.current = selectedValue;
  }, [editing, selectedValue]);

  const snapAndCommit = useCallback(
    (offsetY: number) => {
      const idx = Math.max(0, Math.min(maxValue, Math.round(offsetY / WHEEL_ITEM_HEIGHT)));
      const targetY = idx * WHEEL_ITEM_HEIGHT;
      if (Math.abs(offsetY - targetY) > 0.5) {
        scrollRef.current?.scrollTo({ y: targetY, animated: true });
      }
      if (idx !== lastReportedRef.current) {
        lastReportedRef.current = idx;
        Haptics.selectionAsync().catch(() => {});
        onSelect(idx);
      }
    },
    [maxValue, onSelect],
  );

  const handleScrollEndDrag = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = e.nativeEvent.contentOffset.y;
      // Give momentum a tick to start; if no momentum fling starts, snap immediately
      setTimeout(() => {
        if (!isMomentumRef.current) {
          snapAndCommit(y);
        }
      }, 40);
    },
    [snapAndCommit],
  );

  const handleMomentumStart = useCallback(() => {
    isMomentumRef.current = true;
  }, []);

  const handleMomentumEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      isMomentumRef.current = false;
      snapAndCommit(e.nativeEvent.contentOffset.y);
    },
    [snapAndCommit],
  );

  const commitTypedValue = useCallback(() => {
    const parsed = parseInt(draftText.replace(/\D/g, ''), 10);
    if (Number.isFinite(parsed)) {
      const clamped = Math.max(0, Math.min(maxValue, parsed));
      lastReportedRef.current = clamped;
      onSelect(clamped);
    }
    setEditing(false);
  }, [draftText, maxValue, onSelect]);

  return (
    <View style={styles.wheelCol}>
      <Text style={styles.wheelUnit}>{unitLabel}</Text>
      <View style={styles.wheelViewport}>
        <View pointerEvents="none" style={styles.wheelHighlightBand} />
        {editing ? (
          <View style={styles.wheelEditOverlay}>
            <TextInput
              testID={`${testID}-input`}
              value={draftText}
              onChangeText={(txt) => {
                const digits = txt.replace(/\D/g, '').slice(0, 2);
                setDraftText(digits);
                const parsed = digits.length > 0 ? parseInt(digits, 10) : 0;
                const clamped = Math.max(0, Math.min(maxValue, parsed));
                if (clamped !== lastReportedRef.current) {
                  lastReportedRef.current = clamped;
                  onSelect(clamped);
                }
              }}
              keyboardType="number-pad"
              maxLength={2}
              autoFocus
              selectTextOnFocus
              returnKeyType="done"
              onSubmitEditing={commitTypedValue}
              onBlur={commitTypedValue}
              style={styles.wheelEditInput}
            />
          </View>
        ) : (
          <ScrollView
            ref={scrollRef}
            testID={testID}
            nestedScrollEnabled
            showsVerticalScrollIndicator={false}
            snapToInterval={WHEEL_ITEM_HEIGHT}
            decelerationRate="fast"
            overScrollMode="never"
            onMomentumScrollBegin={handleMomentumStart}
            onMomentumScrollEnd={handleMomentumEnd}
            onScrollEndDrag={handleScrollEndDrag}
            contentContainerStyle={styles.wheelContent}
          >
            {values.map((v) => {
              const isSelected = v === selectedValue;
              return (
                <Pressable
                  key={v}
                  onPress={() => {
                    if (isSelected) {
                      setDraftText(String(selectedValue).padStart(2, '0'));
                      setEditing(true);
                      return;
                    }
                    scrollRef.current?.scrollTo({
                      y: v * WHEEL_ITEM_HEIGHT,
                      animated: true,
                    });
                    if (v !== lastReportedRef.current) {
                      lastReportedRef.current = v;
                      Haptics.selectionAsync().catch(() => {});
                      onSelect(v);
                    }
                  }}
                  style={styles.wheelItem}
                >
                  <Text
                    style={[styles.wheelDigit, isSelected && styles.wheelDigitSelected]}
                    maxFontSizeMultiplier={1.1}
                  >
                    {String(v).padStart(2, '0')}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
      </View>
    </View>
  );
}

export function CookTimerSheet() {
  const router = useRouter();
  const pathname = usePathname();
  const {
    timers,
    nowMs,
    sheetOpen,
    soundId,
    closeSheet,
    setSoundId,
    previewSound,
    stopPreview,
    startTimer,
    pauseTimer,
    resumeTimer,
    addOneMinute,
    dismissTimer,
  } = useCookTimers();

  const [hours, setHours] = useState(0);
  const [minutes, setMinutes] = useState(5);
  const [seconds, setSeconds] = useState(0);
  const [showSoundPicker, setShowSoundPicker] = useState(false);

  const activeSoundLabel =
    COOK_TIMER_SOUNDS.find((s) => s.id === soundId)?.label || COOK_TIMER_SOUNDS[0].label;

  useEffect(() => {
    if (!sheetOpen) {
      setShowSoundPicker(false);
    }
  }, [sheetOpen]);

  const activeTimers = timers.filter((t) => t.status === 'running' || t.status === 'paused');
  const totalSelectedSeconds = hours * 3600 + minutes * 60 + seconds;

  const handleStartCustom = () => {
    Keyboard.dismiss();
    if (totalSelectedSeconds <= 0) return;
    void startTimer({
      label: 'טיימר מותאם',
      durationSeconds: totalSelectedSeconds,
    });
    closeSheet();
  };

  const handleOpenRecipe = (recipeId: string) => {
    const targetPath = `/recipe/${recipeId}`;
    closeSheet();
    if (pathname !== targetPath) {
      router.navigate(targetPath);
    }
  };

  return (
    <ModalSheet
      testID="cook-timer-sheet"
      visible={sheetOpen}
      title={activeTimers.length > 0 ? 'טיימרים פעילים' : 'טיימר חדש'}
      onClose={closeSheet}
      scrollable={false}
      draggable={false}
      size="tall"
    >
      <View style={styles.container}>
        {activeTimers.length > 0 ? (
          <View style={styles.list}>
            {activeTimers.map((timer) => {
              const remaining = getTimerRemainingMs(timer, nowMs);
              const isPaused = timer.status === 'paused';
              const pct =
                timer.initialDurationMs > 0
                  ? Math.max(0, Math.min(100, (remaining / timer.initialDurationMs) * 100))
                  : 0;

              return (
                <View
                  key={timer.id}
                  testID={`cook-timer-row-${timer.id}`}
                  style={[styles.timerRow, isPaused && styles.timerRowPaused]}
                >
                  <View style={styles.rowTop}>
                    <View style={styles.rowInfo}>
                      <Text
                        style={[styles.rowTime, isPaused && styles.rowTimePaused]}
                        maxFontSizeMultiplier={1.15}
                      >
                        {formatTimerCountdown(remaining)}
                      </Text>
                      <View style={styles.rowMeta}>
                        <Text
                          style={[styles.rowLabel, isPaused && styles.rowLabelPaused]}
                          numberOfLines={1}
                        >
                          {timer.label}
                        </Text>
                        {timer.recipeId && timer.recipeName ? (
                          <Pressable
                            onPress={() => handleOpenRecipe(timer.recipeId)}
                            hitSlop={6}
                            style={styles.jumpLink}
                          >
                            <Text style={styles.jumpLinkText} numberOfLines={1}>
                              {timer.recipeName}
                            </Text>
                            <Ionicons name="chevron-back" size={12} color={colors.primaryDark} />
                          </Pressable>
                        ) : null}
                      </View>
                    </View>

                    <View style={styles.rowControls}>
                      <PressableScale
                        testID="cook-timer-add-minute-btn"
                        accessibilityRole="button"
                        accessibilityLabel="הוספת דקה"
                        onPress={() => void addOneMinute(timer.id)}
                        style={[styles.ctrlBtn, isPaused && styles.ctrlBtnPaused]}
                      >
                        <Text style={styles.ctrlBtnText}>+1׳</Text>
                      </PressableScale>

                      <PressableScale
                        testID="cook-timer-toggle-btn"
                        accessibilityRole="button"
                        accessibilityLabel={isPaused ? 'המשך טיימר' : 'השהה טיימר'}
                        onPress={() =>
                          void (isPaused ? resumeTimer(timer.id) : pauseTimer(timer.id))
                        }
                        style={[styles.ctrlBtn, styles.ctrlBtnPrimary]}
                      >
                        <Ionicons
                          name={isPaused ? 'play' : 'pause'}
                          size={15}
                          color={colors.buttonColor}
                        />
                      </PressableScale>

                      <PressableScale
                        testID="cook-timer-delete-btn"
                        accessibilityRole="button"
                        accessibilityLabel="מחיקת טיימר"
                        onPress={() => void dismissTimer(timer.id)}
                        style={styles.deleteBtn}
                      >
                        <Ionicons name="close" size={18} color={colors.ink3} />
                      </PressableScale>
                    </View>
                  </View>

                  <View style={styles.progressTrack}>
                    <View
                      style={[
                        styles.progressFill,
                        isPaused && styles.progressFillPaused,
                        { width: `${pct}%` },
                      ]}
                    />
                  </View>
                </View>
              );
            })}
          </View>
        ) : null}

        <View
          style={[styles.presetsSection, activeTimers.length > 0 && styles.presetsSectionDivided]}
        >
          <Text style={styles.presetsHeading}>טיימר מהיר</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.presetsSingleLine}
          >
            {QUICK_PRESETS_MIN.map((mins) => (
              <PressableScale
                key={mins}
                testID={`cook-timer-preset-${mins}`}
                accessibilityRole="button"
                onPress={() => {
                  void startTimer({
                    label: `טיימר ${mins} דק׳`,
                    durationSeconds: mins * 60,
                  });
                }}
                style={styles.presetChip}
              >
                <Text style={styles.presetChipText} maxFontSizeMultiplier={1.15}>
                  {`${mins} דק׳`}
                </Text>
              </PressableScale>
            ))}
          </ScrollView>

          <View style={styles.pickerCard}>
            <View style={styles.pickerRow}>
              <DurationWheelColumn
                testID="cook-timer-wheel-seconds"
                unitLabel="שניות"
                maxValue={59}
                selectedValue={seconds}
                onSelect={setSeconds}
              />
              <Text style={styles.pickerColon}>:</Text>
              <DurationWheelColumn
                testID="cook-timer-wheel-minutes"
                unitLabel="דקות"
                maxValue={59}
                selectedValue={minutes}
                onSelect={setMinutes}
              />
              <Text style={styles.pickerColon}>:</Text>
              <DurationWheelColumn
                testID="cook-timer-wheel-hours"
                unitLabel="שעות"
                maxValue={5}
                selectedValue={hours}
                onSelect={setHours}
              />
            </View>

            <PressableScale
              testID="cook-timer-custom-start-btn"
              accessibilityRole="button"
              disabled={totalSelectedSeconds <= 0}
              onPress={handleStartCustom}
              style={[
                styles.customStartBtn,
                totalSelectedSeconds <= 0 && styles.customStartBtnDisabled,
              ]}
            >
              <Text style={styles.customStartText}>הפעל טיימר</Text>
            </PressableScale>
          </View>

          <Pressable
            testID="cook-timer-sheet-sound-toggle"
            accessibilityRole="button"
            onPress={() => {
              if (showSoundPicker) stopPreview();
              setShowSoundPicker((prev) => !prev);
            }}
            style={styles.soundRowBtn}
          >
            <View style={styles.soundRowLeft}>
              <Ionicons name="musical-notes-outline" size={16} color={colors.primaryDark} />
              <Text style={styles.soundRowLabel} numberOfLines={1}>
                {`צליל: ${activeSoundLabel}`}
              </Text>
            </View>
            <Ionicons
              name={showSoundPicker ? 'chevron-up' : 'chevron-down'}
              size={16}
              color={colors.ink3}
            />
          </Pressable>

          {showSoundPicker ? (
            <View style={styles.soundChipsWrap}>
              {COOK_TIMER_SOUNDS.map((opt) => {
                const active = opt.id === soundId;
                return (
                  <Pressable
                    key={opt.id}
                    testID={`cook-timer-sheet-sound-${opt.id}`}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: active }}
                    onPress={() => {
                      void setSoundId(opt.id as CookTimerSoundId);
                      void previewSound(opt.id as CookTimerSoundId);
                    }}
                    style={[styles.soundChip, active && styles.soundChipActive]}
                  >
                    <Ionicons
                      name={active ? 'checkmark-circle' : 'volume-medium-outline'}
                      size={14}
                      color={active ? colors.surface1 : colors.primaryDark}
                    />
                    <Text
                      style={[styles.soundChipLabel, active && styles.soundChipLabelActive]}
                      numberOfLines={1}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </View>
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
    paddingBottom: spacing.md,
  },
  list: {
    gap: spacing.sm,
  },
  timerRow: {
    backgroundColor: colors.surface1,
    borderRadius: radii.md,
    borderWidth: 1.25,
    borderColor: colors.primary,
    overflow: 'hidden',
  },
  timerRowPaused: {
    borderColor: colors.hairlineStrong,
    backgroundColor: colors.surface2,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingVertical: 11,
    paddingHorizontal: spacing.md,
  },
  rowInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    flex: 1,
    minWidth: 0,
  },
  rowTime: {
    fontSize: 22,
    ...fontStyles.bodyBold,
    fontVariant: ['tabular-nums'],
    color: colors.primaryDark,
    minWidth: 62,
    includeFontPadding: false,
  },
  rowTimePaused: {
    color: colors.ink3,
  },
  rowMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  rowLabel: {
    fontSize: 14,
    ...fontStyles.bodyBold,
    color: colors.ink,
    textAlign: 'left',
  },
  rowLabelPaused: {
    color: colors.ink2,
  },
  jumpLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    alignSelf: 'flex-start',
  },
  jumpLinkText: {
    fontSize: 12,
    ...fontStyles.bodyMedium,
    color: colors.primaryDark,
    flexShrink: 1,
  },
  rowControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  ctrlBtn: {
    height: 34,
    minWidth: 34,
    paddingHorizontal: 9,
    borderRadius: radii.pill,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctrlBtnPaused: {
    backgroundColor: colors.surface1,
  },
  ctrlBtnPrimary: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  ctrlBtnText: {
    fontSize: 12.5,
    ...fontStyles.bodyBold,
    color: colors.ink,
    includeFontPadding: false,
  },
  deleteBtn: {
    width: 30,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrack: {
    height: 3,
    backgroundColor: colors.surface2,
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.primary,
  },
  progressFillPaused: {
    backgroundColor: colors.ink4,
  },
  presetsSection: {
    gap: spacing.sm,
  },
  presetsSectionDivided: {
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
    paddingTop: spacing.md,
  },
  presetsHeading: {
    fontSize: 12.5,
    ...fontStyles.bodyBold,
    color: colors.ink3,
    textAlign: 'left',
  },
  presetsSingleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2,
  },
  presetChip: {
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    borderRadius: radii.pill,
    paddingVertical: 7,
    paddingHorizontal: 13,
  },
  presetChipText: {
    fontSize: 12.5,
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
    includeFontPadding: false,
  },
  pickerCard: {
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    borderRadius: radii.lg,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    gap: spacing.md,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  wheelCol: {
    alignItems: 'center',
    width: 76,
    gap: 4,
  },
  wheelUnit: {
    fontSize: 11,
    ...fontStyles.bodyBold,
    color: colors.ink3,
  },
  wheelViewport: {
    height: WHEEL_HEIGHT,
    width: '100%',
    overflow: 'hidden',
    position: 'relative',
  },
  wheelHighlightBand: {
    position: 'absolute',
    top: WHEEL_ITEM_HEIGHT,
    left: 4,
    right: 4,
    height: WHEEL_ITEM_HEIGHT,
    borderRadius: radii.sm,
    backgroundColor: colors.surface2,
  },
  wheelContent: {
    paddingVertical: WHEEL_ITEM_HEIGHT,
  },
  wheelEditOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wheelEditInput: {
    width: 62,
    height: WHEEL_ITEM_HEIGHT,
    textAlign: 'center',
    fontSize: 25,
    ...fontStyles.bodyBold,
    fontVariant: ['tabular-nums'],
    color: colors.primaryDark,
    padding: 0,
    includeFontPadding: false,
  },
  wheelItem: {
    height: WHEEL_ITEM_HEIGHT,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  wheelDigit: {
    fontSize: 20,
    ...fontStyles.bodyMedium,
    fontVariant: ['tabular-nums'],
    color: colors.ink4,
    includeFontPadding: false,
  },
  wheelDigitSelected: {
    fontSize: 25,
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
  },
  pickerColon: {
    fontSize: 22,
    ...fontStyles.bodyBold,
    color: colors.ink3,
    marginTop: 18,
  },
  customStartBtn: {
    height: 44,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  customStartBtnDisabled: {
    opacity: 0.4,
  },
  customStartText: {
    fontSize: 14.5,
    ...fontStyles.bodyBold,
    color: colors.buttonColor,
  },
  soundRowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  soundRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flex: 1,
  },
  soundRowLabel: {
    fontSize: 13,
    ...fontStyles.bodyBold,
    color: colors.ink2,
  },
  soundChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  soundChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: radii.pill,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  soundChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  soundChipLabel: {
    fontSize: 12.5,
    ...fontStyles.bodyBold,
    color: colors.ink,
  },
  soundChipLabelActive: {
    color: colors.surface1,
  },
});
