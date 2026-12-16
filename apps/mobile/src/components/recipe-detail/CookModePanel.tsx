import React, { useEffect, useMemo, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { Ionicons } from '@expo/vector-icons';
import {
  formatTimerCountdown,
  resolveStepTimersForRecipe,
  type RecipeStepTimersPayload,
} from '@cookbook/core/recipe-utils/step-timers';
import { getTimerRemainingMs, useCookTimers } from '@/context/CookTimerContext';
import { colors, fontStyles, radii, shadows, spacing, statusColors, typeScale } from '@/theme';
import { HorizontalFadeScroll, PressableScale } from '@/components/ui';
import { useHorizontalAutoCenter } from '@/hooks/useHorizontalAutoCenter';

export const COOK_MODE_WAKE_TAG = 'cook-mode';

export interface CookModeStep {
  stepIndex: number;
  text: string;
  stageTitle?: string;
}

export interface CookModeIngredientPeekItem {
  index: number;
  amount: string;
  unit: string;
  item: string;
  sectionTitle?: string;
  checked: boolean;
}

export interface CookModePanelProps {
  enabled: boolean;
  onToggle: () => void;
  steps: CookModeStep[];
  activeStepIndex: number;
  onSelectStep: (stepIndex: number) => void;
  ingredients?: CookModeIngredientPeekItem[];
  onToggleIngredient?: (index: number) => void;
  /** Optional sibling pill rendered beside the compact Cook Mode toggle (e.g. Add to Meal on Recipe Detail). */
  secondaryAction?: React.ReactNode;
  toggleTestID?: string;
  recipeId?: string;
  recipeName?: string;
  stepTimers?: RecipeStepTimersPayload;
}

interface CookStageSummary {
  key: string;
  stageNumber: number;
  title: string;
  firstStepIndex: number;
  lastStepIndex: number;
}

/**
 * P0 Cook Mode wake-lock lifecycle hook:
 * - Acquires `expo-keep-awake` under tag `'cook-mode'` while enabled & foregrounded.
 * - Immediately releases wake lock when `AppState` leaves `'active'` (background/inactive)
 *   and reacquires when returning to `'active'` while still enabled.
 * - ALWAYS releases wake lock in `useEffect` cleanup on toggle-off or unmount.
 */
export function useCookModeWakeLock(enabled: boolean): boolean {
  const [wakeLockActive, setWakeLockActive] = useState(false);

  useEffect(() => {
    let active = true;

    const acquire = () => {
      activateKeepAwakeAsync(COOK_MODE_WAKE_TAG)
        .then(() => {
          if (active) setWakeLockActive(true);
        })
        .catch(() => {
          if (active) setWakeLockActive(false);
        });
    };

    const release = () => {
      deactivateKeepAwake(COOK_MODE_WAKE_TAG).catch(() => {});
      if (active) setWakeLockActive(false);
    };

    if (!enabled) {
      release();
      return () => {
        active = false;
        deactivateKeepAwake(COOK_MODE_WAKE_TAG).catch(() => {});
      };
    }

    if (AppState.currentState === 'active') {
      acquire();
    }

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        acquire();
      } else {
        release();
      }
    });

    return () => {
      active = false;
      appStateSub.remove();
      deactivateKeepAwake(COOK_MODE_WAKE_TAG).catch(() => {});
    };
  }, [enabled]);

  return wakeLockActive;
}

export function CookModePanel({
  enabled,
  onToggle,
  steps,
  activeStepIndex,
  onSelectStep,
  ingredients = [],
  onToggleIngredient,
  secondaryAction,
  toggleTestID = 'cook-mode-toggle',
  recipeId = '',
  recipeName = '',
  stepTimers,
}: CookModePanelProps) {
  useCookModeWakeLock(enabled);
  const [peekOpen, setPeekOpen] = useState(false);
  const { nowMs, startTimer, openSheet, findActiveStepTimer } = useCookTimers();

  useEffect(() => {
    if (!enabled) setPeekOpen(false);
  }, [enabled]);

  const totalSteps = steps.length;
  const safeIndex =
    totalSteps > 0
      ? activeStepIndex >= 0 && activeStepIndex < totalSteps
        ? activeStepIndex
        : 0
      : -1;
  const currentStep = safeIndex >= 0 ? steps[safeIndex] : null;
  const stepTimersByStep = useMemo(
    () => resolveStepTimersForRecipe({ stepTimers }, steps),
    [stepTimers, steps],
  );
  const currentStepTimers = currentStep ? (stepTimersByStep.get(currentStep.stepIndex) ?? []) : [];
  const canGoPrev = safeIndex > 0;
  const canGoNext = safeIndex >= 0 && safeIndex < totalSteps - 1;
  const progressPct = totalSteps > 0 && safeIndex >= 0 ? ((safeIndex + 1) / totalSteps) * 100 : 0;

  // Build ordered stage summaries for multi-stage recipes
  const stageSummaries = useMemo<CookStageSummary[]>(() => {
    const list: CookStageSummary[] = [];
    for (const step of steps) {
      const title = (step.stageTitle || '').trim();
      if (!title) continue;
      const last = list[list.length - 1];
      if (last && last.title === title) {
        last.lastStepIndex = step.stepIndex;
      } else {
        list.push({
          key: `stage-${list.length}`,
          stageNumber: list.length + 1,
          title,
          firstStepIndex: step.stepIndex,
          lastStepIndex: step.stepIndex,
        });
      }
    }
    return list;
  }, [steps]);

  const activeStage = useMemo(
    () =>
      stageSummaries.find(
        (st) => safeIndex >= st.firstStepIndex && safeIndex <= st.lastStepIndex,
      ) ?? null,
    [stageSummaries, safeIndex],
  );

  const {
    scrollRef: stageScrollRef,
    onScrollLayout: onStageScrollLayout,
    onContentSizeChange: onStageContentSizeChange,
    onItemLayout: onStageItemLayout,
  } = useHorizontalAutoCenter(activeStage?.key ?? null, enabled && stageSummaries.length > 1);

  return (
    <View style={styles.wrapper}>
      {/* Compact Single-Row Action Bar: Optional Meal Pill + Cook Mode Toggle */}
      <View style={styles.actionBarRow}>
        {secondaryAction ? <View style={styles.actionSlot}>{secondaryAction}</View> : null}

        <PressableScale
          variant="button"
          testID={toggleTestID}
          accessibilityRole="switch"
          accessibilityState={{ checked: enabled }}
          accessibilityLabel="מצב בישול"
          onPress={onToggle}
          style={[
            styles.togglePill,
            secondaryAction ? styles.togglePillPaired : styles.togglePillSolo,
            enabled && styles.togglePillActive,
          ]}
        >
          <View style={styles.toggleLabelCluster}>
            <Ionicons
              name={enabled ? 'flame' : 'flame-outline'}
              size={18}
              color={enabled ? colors.primaryDark : colors.ink2}
            />
            <Text
              style={[styles.toggleTitle, enabled && styles.toggleTitleActive]}
              numberOfLines={1}
              maxFontSizeMultiplier={1.2}
            >
              מצב בישול
            </Text>
            {!secondaryAction ? (
              <Text style={styles.toggleSoloHint} numberOfLines={1} maxFontSizeMultiplier={1.15}>
                {enabled ? '· מסך דלוק' : '· מסך דלוק ושלבים מוגדלים'}
              </Text>
            ) : null}
          </View>

          <View style={[styles.switchTrack, enabled && styles.switchTrackOn]}>
            <View style={[styles.switchThumb, enabled && styles.switchThumbOn]} />
          </View>
        </PressableScale>
      </View>

      {/* Active Cook Mode Panel (Non-destructive — pushes recipe content down cleanly) */}
      {enabled ? (
        <View testID="cook-mode-banner" collapsable={false} style={[styles.banner, shadows.level2]}>
          <View style={styles.bannerTopRow}>
            <View testID="cook-mode-wake-lock-badge" collapsable={false} style={styles.wakeBadge}>
              <Ionicons name="sunny-outline" size={14} color={colors.primaryDark} />
              <Text style={styles.wakeBadgeText} maxFontSizeMultiplier={1.2}>
                המסך יישאר דלוק
              </Text>
            </View>

            <View style={styles.bannerTopActions}>
              <PressableScale
                testID="cook-mode-quick-timer-btn"
                onPress={openSheet}
                accessibilityRole="button"
                accessibilityLabel="טיימר מהיר"
                hitSlop={{ top: 7, bottom: 7, left: 4, right: 4 }}
                style={styles.peekToggleBtn}
              >
                <Ionicons name="timer-outline" size={15} color={colors.primaryDark} />
                <Ionicons name="add" size={14} color={colors.primaryDark} />
              </PressableScale>

              {ingredients.length > 0 ? (
                <PressableScale
                  testID="cook-mode-ingredients-peek-btn"
                  onPress={() => setPeekOpen((prev) => !prev)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: peekOpen }}
                  hitSlop={{ top: 7, bottom: 7, left: 4, right: 4 }}
                  style={[styles.peekToggleBtn, peekOpen && styles.peekToggleBtnOpen]}
                >
                  <Ionicons
                    name={peekOpen ? 'chevron-up' : 'list-outline'}
                    size={15}
                    color={colors.primaryDark}
                  />
                  <Text style={styles.peekToggleText} maxFontSizeMultiplier={1.2}>
                    {peekOpen ? 'הסתר מצרכים' : 'הצצה במצרכים'}
                  </Text>
                </PressableScale>
              ) : null}
            </View>
          </View>

          {peekOpen && ingredients.length > 0 ? (
            <View style={styles.peekBox}>
              {ingredients.map((ing) => (
                <Pressable
                  key={`peek-${ing.index}`}
                  onPress={() => onToggleIngredient?.(ing.index)}
                  style={styles.peekRow}
                >
                  <View style={[styles.peekCheck, ing.checked && styles.peekCheckActive]}>
                    {ing.checked ? (
                      <Ionicons name="checkmark" size={12} color={colors.buttonColor} />
                    ) : null}
                  </View>
                  <Text
                    style={[styles.peekItemText, ing.checked && styles.peekItemChecked]}
                    numberOfLines={2}
                  >
                    {[ing.amount, ing.unit, ing.item].filter(Boolean).join(' ')}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}

          {currentStep ? (
            <View style={styles.stepFocusBox}>
              {/* Step Counter + Progress Bar */}
              <View style={styles.progressSection}>
                <View style={styles.stepMetaRow}>
                  <Text style={styles.stepCounter} maxFontSizeMultiplier={1.25}>
                    {`שלב ${safeIndex + 1} מתוך ${totalSteps}`}
                  </Text>
                  <Text style={styles.progressPctText} maxFontSizeMultiplier={1.2}>
                    {`${Math.round(progressPct)}%`}
                  </Text>
                </View>

                <View
                  testID="cook-mode-progress-bar"
                  accessibilityRole="progressbar"
                  accessibilityValue={{ min: 0, max: totalSteps, now: safeIndex + 1 }}
                  style={styles.progressTrack}
                >
                  <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
                </View>
              </View>

              {/* Multi-Stage Jump Pills (when recipe has 2+ named stages) */}
              {stageSummaries.length > 1 ? (
                <HorizontalFadeScroll
                  ref={stageScrollRef}
                  containerStyle={styles.stagePillsBleed}
                  contentContainerStyle={styles.stagePillsRow}
                  onLayout={onStageScrollLayout}
                  onContentSizeChange={onStageContentSizeChange}
                >
                  {stageSummaries.map((st) => {
                    const isStageActive = activeStage?.key === st.key;
                    return (
                      <View key={st.key} onLayout={(e) => onStageItemLayout(st.key, e)}>
                        <PressableScale
                          variant="button"
                          testID={`cook-mode-stage-pill-${st.stageNumber - 1}`}
                          accessibilityRole="button"
                          accessibilityState={{ selected: isStageActive }}
                          onPress={() => onSelectStep(st.firstStepIndex)}
                          style={[styles.stagePill, isStageActive && styles.stagePillActive]}
                        >
                          <Text
                            style={[
                              styles.stagePillLabel,
                              isStageActive && styles.stagePillLabelActive,
                            ]}
                            numberOfLines={1}
                            maxFontSizeMultiplier={1.2}
                          >
                            {`${st.stageNumber}. ${st.title}`}
                          </Text>
                        </PressableScale>
                      </View>
                    );
                  })}
                </HorizontalFadeScroll>
              ) : currentStep.stageTitle ? (
                <View style={styles.singleStageEyebrow}>
                  <Text
                    style={styles.singleStageText}
                    numberOfLines={1}
                    maxFontSizeMultiplier={1.2}
                  >
                    {currentStep.stageTitle}
                  </Text>
                </View>
              ) : null}

              <Text style={styles.enlargedStepText}>{currentStep.text}</Text>

              {currentStepTimers.length > 0 ? (
                <View testID="cook-mode-timer-chips" style={styles.timerChipsRow}>
                  {currentStepTimers.map((timerSpec, idx) => {
                    const active = findActiveStepTimer(
                      recipeId,
                      currentStep.stepIndex,
                      timerSpec.seconds,
                    );
                    const isRunning = active?.status === 'running';
                    const isPaused = active?.status === 'paused';
                    const remaining = active ? getTimerRemainingMs(active, nowMs) : 0;

                    return (
                      <PressableScale
                        key={`step-timer-${currentStep.stepIndex}-${idx}-${timerSpec.seconds}`}
                        testID={`cook-mode-timer-chip-${idx}`}
                        accessibilityRole="button"
                        accessibilityLabel={
                          active
                            ? `טיימר פעיל ${formatTimerCountdown(remaining)}`
                            : `הפעל טיימר ${timerSpec.chipLabel}`
                        }
                        onPress={() => {
                          if (active) {
                            openSheet();
                          } else {
                            void startTimer({
                              label: timerSpec.label || `שלב ${safeIndex + 1}`,
                              recipeId,
                              recipeName,
                              stepIndex: currentStep.stepIndex,
                              durationSeconds: timerSpec.seconds,
                            });
                          }
                        }}
                        style={[
                          styles.timerChip,
                          isRunning && styles.timerChipRunning,
                          isPaused && styles.timerChipPaused,
                        ]}
                      >
                        {active ? (
                          <>
                            <View
                              style={[styles.timerChipDot, isPaused && styles.timerChipDotPaused]}
                            />
                            <Text
                              style={[
                                styles.timerChipText,
                                styles.timerChipCountdown,
                                isRunning && styles.timerChipTextActive,
                                isPaused && styles.timerChipTextPaused,
                              ]}
                              maxFontSizeMultiplier={1.15}
                            >
                              {formatTimerCountdown(remaining)}
                            </Text>
                          </>
                        ) : (
                          <>
                            <Ionicons name="timer-outline" size={15} color={colors.primaryDark} />
                            <Text style={styles.timerChipText} maxFontSizeMultiplier={1.15}>
                              {timerSpec.chipLabel}
                            </Text>
                          </>
                        )}
                      </PressableScale>
                    );
                  })}
                </View>
              ) : null}

              <View style={styles.navButtonsRow}>
                <PressableScale
                  testID="cook-mode-prev-btn"
                  disabled={!canGoPrev}
                  onPress={() => canGoPrev && onSelectStep(safeIndex - 1)}
                  accessibilityRole="button"
                  accessibilityLabel="שלב קודם"
                  style={[
                    styles.stepNavBtn,
                    styles.stepNavBtnSecondary,
                    !canGoPrev && styles.stepNavBtnDisabled,
                  ]}
                >
                  <Ionicons name="chevron-forward" size={18} color={colors.ink} />
                  <Text style={styles.stepNavSecondaryText} maxFontSizeMultiplier={1.25}>
                    שלב קודם
                  </Text>
                </PressableScale>

                <PressableScale
                  testID="cook-mode-next-btn"
                  disabled={!canGoNext}
                  onPress={() => canGoNext && onSelectStep(safeIndex + 1)}
                  accessibilityRole="button"
                  accessibilityLabel="שלב הבא"
                  style={[
                    styles.stepNavBtn,
                    styles.stepNavBtnPrimary,
                    !canGoNext && styles.stepNavBtnDisabled,
                  ]}
                >
                  <Text style={styles.stepNavPrimaryText} maxFontSizeMultiplier={1.25}>
                    שלב הבא
                  </Text>
                  <Ionicons name="chevron-back" size={18} color={colors.buttonColor} />
                </PressableScale>
              </View>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: spacing.sm,
  },
  actionBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  actionSlot: {
    flex: 1,
  },
  togglePill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radii.pill,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
  },
  togglePillPaired: {
    flex: 1,
  },
  togglePillSolo: {
    flex: 1,
    borderRadius: radii.lg,
  },
  togglePillActive: {
    backgroundColor: statusColors.approvedBg,
    borderColor: colors.primary,
  },
  toggleLabelCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  toggleTitle: {
    fontSize: 13.5,
    ...fontStyles.bodyBold,
    color: colors.ink,
    includeFontPadding: false,
  },
  toggleTitleActive: {
    color: colors.primaryDark,
  },
  toggleSoloHint: {
    flex: 1,
    fontSize: 12,
    ...fontStyles.body,
    color: colors.ink3,
    textAlign: 'left',
    includeFontPadding: false,
  },
  switchTrack: {
    width: 38,
    height: 22,
    borderRadius: radii.pill,
    backgroundColor: colors.hairlineStrong,
    padding: 2.5,
    justifyContent: 'center',
    alignItems: 'flex-start',
    flexShrink: 0,
  },
  switchTrackOn: {
    backgroundColor: colors.primary,
    alignItems: 'flex-end',
  },
  switchThumb: {
    width: 17,
    height: 17,
    borderRadius: radii.pill,
    backgroundColor: colors.surface1,
  },
  switchThumbOn: {
    backgroundColor: colors.buttonColor,
  },
  banner: {
    backgroundColor: colors.surface1,
    borderRadius: radii.lg,
    borderWidth: 1.5,
    borderColor: colors.primary,
    padding: spacing.lg,
    gap: spacing.md,
  },
  bannerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  bannerTopActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  wakeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: statusColors.approvedBg,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.primary,
    paddingVertical: 5,
    paddingHorizontal: 11,
  },
  wakeBadgeText: {
    fontSize: 12.5,
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
    includeFontPadding: false,
  },
  peekToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.surface2,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  peekToggleBtnOpen: {
    borderColor: colors.primary,
  },
  peekToggleText: {
    fontSize: 12.5,
    ...fontStyles.bodyMedium,
    color: colors.primaryDark,
    includeFontPadding: false,
  },
  peekBox: {
    backgroundColor: colors.surface0,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: spacing.md,
    gap: spacing.sm,
  },
  peekRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: 3,
  },
  peekCheck: {
    width: 18,
    height: 18,
    borderRadius: radii.xs,
    borderWidth: 1.5,
    borderColor: colors.hairlineStrong,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface1,
  },
  peekCheckActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  peekItemText: {
    flex: 1,
    fontSize: 14,
    ...fontStyles.body,
    color: colors.ink,
    textAlign: 'left',
  },
  peekItemChecked: {
    color: colors.ink3,
    textDecorationLine: 'line-through',
  },
  stepFocusBox: {
    gap: spacing.md,
  },
  progressSection: {
    gap: 6,
  },
  stepMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  stepCounter: {
    fontSize: typeScale.stepMinus1,
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
    includeFontPadding: false,
  },
  progressPctText: {
    fontSize: 12,
    ...fontStyles.bodyMedium,
    color: colors.ink3,
    includeFontPadding: false,
  },
  progressTrack: {
    height: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.surface2,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
  },
  stagePillsBleed: {
    marginHorizontal: -spacing.lg,
  },
  stagePillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.lg,
    paddingVertical: 2,
  },
  stagePill: {
    paddingVertical: 5,
    paddingHorizontal: 11,
    borderRadius: radii.pill,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.hairline,
    minHeight: 30,
    justifyContent: 'center',
  },
  stagePillActive: {
    backgroundColor: statusColors.approvedBg,
    borderColor: colors.primary,
  },
  stagePillLabel: {
    fontSize: 12,
    ...fontStyles.bodyMedium,
    color: colors.ink3,
    includeFontPadding: false,
  },
  stagePillLabelActive: {
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
  },
  singleStageEyebrow: {
    alignSelf: 'flex-start',
    backgroundColor: statusColors.approvedBg,
    borderRadius: radii.pill,
    paddingVertical: 4,
    paddingHorizontal: 10,
  },
  singleStageText: {
    fontSize: 12,
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
    includeFontPadding: false,
  },
  enlargedStepText: {
    fontSize: 20,
    ...fontStyles.bodyMedium,
    color: colors.ink,
    lineHeight: 32,
    textAlign: 'left',
  },
  timerChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
  },
  timerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: statusColors.approvedBg,
    borderWidth: 1.25,
    borderColor: colors.primary,
    borderRadius: radii.pill,
    paddingVertical: 7,
    paddingHorizontal: 13,
  },
  timerChipRunning: {
    backgroundColor: colors.primaryDark,
    borderColor: colors.primaryDark,
  },
  timerChipPaused: {
    backgroundColor: statusColors.pendingBg,
    borderColor: colors.caution,
  },
  timerChipDot: {
    width: 7,
    height: 7,
    borderRadius: radii.pill,
    backgroundColor: colors.primaryBright,
  },
  timerChipDotPaused: {
    backgroundColor: colors.caution,
  },
  timerChipText: {
    fontSize: 13.5,
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
    includeFontPadding: false,
  },
  timerChipCountdown: {
    fontVariant: ['tabular-nums'],
  },
  timerChipTextActive: {
    color: colors.buttonColor,
  },
  timerChipTextPaused: {
    color: colors.caution,
  },
  navButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  stepNavBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 46,
    borderRadius: radii.md,
    paddingVertical: 10,
    paddingHorizontal: spacing.md,
  },
  stepNavBtnSecondary: {
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
  },
  stepNavBtnPrimary: {
    backgroundColor: colors.primary,
  },
  stepNavBtnDisabled: {
    opacity: 0.4,
  },
  stepNavSecondaryText: {
    fontSize: typeScale.step0,
    ...fontStyles.bodyBold,
    color: colors.ink,
    includeFontPadding: false,
  },
  stepNavPrimaryText: {
    fontSize: typeScale.step0,
    ...fontStyles.bodyBold,
    color: colors.buttonColor,
    includeFontPadding: false,
  },
});
