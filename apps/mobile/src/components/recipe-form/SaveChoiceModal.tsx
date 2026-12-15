import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { STAGE } from '@cookbook/core/recipe-model';
import type { RecipeCompleteness } from '@cookbook/core/recipe-utils/recipe-data-utils';
import { colors, fontStyles, radii, shadows, spacing, statusColors, typeScale } from '@/theme';
import { Button, PressableScale } from '@/components/ui';

export type RecipeSaveStage = 'tested' | 'to-try';

export interface SaveChoiceResult {
  stage: RecipeSaveStage;
  submit: boolean;
}

export interface SaveChoiceModalProps {
  visible: boolean;
  defaultStage?: RecipeSaveStage;
  submitting?: boolean;
  completeness?: RecipeCompleteness | null;
  onConfirm: (choice: SaveChoiceResult) => void;
  onReturnToComplete?: () => void;
  onCancel: () => void;
}

const PRIVATE_NOTE = 'רק אתם ומנהלי הספר רואים אותו.';

export function SaveChoiceModal({
  visible,
  defaultStage = STAGE.TESTED,
  submitting = false,
  completeness = null,
  onConfirm,
  onReturnToComplete,
  onCancel,
}: SaveChoiceModalProps) {
  const [stage, setStage] = useState<RecipeSaveStage>(defaultStage);
  const [submit, setSubmit] = useState<boolean>(false);
  const isDraft = Boolean(completeness && !completeness.isComplete);

  // Reset choices to defaults each time the dialog opens
  useEffect(() => {
    if (visible) {
      setStage(defaultStage);
      setSubmit(false);
    }
  }, [visible, defaultStage]);

  const effectiveSubmit = isDraft ? false : submit;
  const whereText = stage === STAGE.TO_TRY ? 'יישמר ב־״לנסות״' : 'יישמר ב־״הספרייה שלי״';
  const showToTrySubmitWarning = effectiveSubmit && stage === STAGE.TO_TRY;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={() => {
        if (!submitting) onCancel();
      }}
    >
      <View style={styles.overlay}>
        <Pressable
          style={styles.backdrop}
          onPress={() => {
            if (!submitting) onCancel();
          }}
        />
        <View testID="save-choice-modal" style={styles.dialog}>
          <Text style={styles.title}>איך לשמור את המתכון?</Text>

          {/* Question 1: ניסיתם אותו? */}
          <View style={styles.questionBlock}>
            <Text style={styles.legend}>ניסיתם אותו?</Text>
            <View style={styles.optionsGrid}>
              <PressableScale
                testID="save-choice-tested-btn"
                accessibilityRole="radio"
                accessibilityState={{ selected: stage === STAGE.TESTED }}
                disabled={submitting}
                onPress={() => setStage(STAGE.TESTED)}
                style={[styles.optionCard, stage === STAGE.TESTED && styles.optionCardSelected]}
              >
                <View style={styles.optionHeader}>
                  <Ionicons
                    name={stage === STAGE.TESTED ? 'radio-button-on' : 'radio-button-off'}
                    size={18}
                    color={stage === STAGE.TESTED ? colors.primaryDark : colors.ink4}
                  />
                  <Text style={styles.optionTitle}>ניסיתי</Text>
                </View>
                <Text style={styles.optionSubtitle}>לספרייה שלי</Text>
              </PressableScale>

              <PressableScale
                testID="save-choice-to-try-btn"
                accessibilityRole="radio"
                accessibilityState={{ selected: stage === STAGE.TO_TRY }}
                disabled={submitting}
                onPress={() => setStage(STAGE.TO_TRY)}
                style={[styles.optionCard, stage === STAGE.TO_TRY && styles.optionCardSelected]}
              >
                <View style={styles.optionHeader}>
                  <Ionicons
                    name={stage === STAGE.TO_TRY ? 'radio-button-on' : 'radio-button-off'}
                    size={18}
                    color={stage === STAGE.TO_TRY ? colors.primaryDark : colors.ink4}
                  />
                  <Text style={styles.optionTitle}>עוד לא</Text>
                </View>
                <Text style={styles.optionSubtitle}>ל״לנסות״</Text>
              </PressableScale>
            </View>
          </View>

          {/* Question 2: מי יראה אותו? */}
          <View style={styles.questionBlock}>
            <Text style={styles.legend}>מי יראה אותו?</Text>
            <View style={styles.optionsGrid}>
              <PressableScale
                testID="save-choice-private-btn"
                accessibilityRole="radio"
                accessibilityState={{ selected: !effectiveSubmit }}
                accessibilityLabel="שמירה פרטית - רק אני"
                disabled={submitting}
                onPress={() => setSubmit(false)}
                style={[styles.optionCard, !effectiveSubmit && styles.optionCardSelected]}
              >
                <View style={styles.optionHeader}>
                  <Ionicons
                    name={!effectiveSubmit ? 'radio-button-on' : 'radio-button-off'}
                    size={18}
                    color={!effectiveSubmit ? colors.primaryDark : colors.ink4}
                  />
                  <Text style={styles.optionTitle}>רק אני</Text>
                </View>
                <Text style={styles.optionSubtitle}>
                  {isDraft ? 'שמירה כטיוטה' : 'שמירה פרטית'}
                </Text>
              </PressableScale>

              <PressableScale
                testID="save-choice-submit-btn"
                accessibilityRole="radio"
                accessibilityState={{ selected: effectiveSubmit, disabled: submitting || isDraft }}
                accessibilityLabel="שמירה ושליחה למשפחה"
                disabled={submitting || isDraft}
                onPress={() => {
                  if (!isDraft) setSubmit(true);
                }}
                style={[
                  styles.optionCard,
                  effectiveSubmit && styles.optionCardSelected,
                  isDraft && styles.optionCardDisabled,
                ]}
              >
                <View style={styles.optionHeader}>
                  <Ionicons
                    name={effectiveSubmit ? 'radio-button-on' : 'radio-button-off'}
                    size={18}
                    color={effectiveSubmit ? colors.primaryDark : colors.ink4}
                  />
                  <Text style={styles.optionTitle}>כל המשפחה</Text>
                </View>
                <Text style={[styles.optionSubtitle, isDraft && styles.optionSubtitleDraft]}>
                  {isDraft ? 'דרושה השלמה' : 'שמירה ושליחה'}
                </Text>
              </PressableScale>
            </View>
          </View>

          {/* Live summary & soft warning */}
          <View
            testID="save-choice-summary"
            style={[
              styles.summaryBox,
              (showToTrySubmitWarning || isDraft) && styles.summaryBoxWarn,
            ]}
          >
            {isDraft && completeness ? (
              <>
                <Text style={styles.summaryText}>
                  יישמר כ<Text style={styles.summaryBold}>טיוטה</Text>{' '}
                  {stage === STAGE.TO_TRY ? 'ב״לנסות״' : 'ב״הספרייה שלי״'}. כדי לשלוח לכל המשפחה{' '}
                  {completeness.summary}.
                </Text>
                {onReturnToComplete ? (
                  <Pressable
                    testID="save-choice-complete-btn"
                    onPress={onReturnToComplete}
                    style={styles.completeLinkWrap}
                  >
                    <Text style={styles.completeLinkText}>חזרה לטופס להשלמה</Text>
                  </Pressable>
                ) : null}
              </>
            ) : showToTrySubmitWarning ? (
              <Text style={styles.summaryText}>
                {whereText} ויישלח לאישור מנהל. עוד לא ניסיתם את המתכון, כדאי לנסות קודם אבל אפשר
                לשלוח בכל זאת.
              </Text>
            ) : effectiveSubmit ? (
              <Text style={styles.summaryText}>
                {whereText} ויישלח לאישור מנהל להוספה לספר המשפחתי.
              </Text>
            ) : (
              <Text style={styles.summaryText}>
                {whereText}. {PRIVATE_NOTE}
              </Text>
            )}
          </View>

          {/* Footer actions */}
          <View style={styles.actions}>
            <Button
              testID="save-choice-cancel-btn"
              label="ביטול"
              variant="secondary"
              disabled={submitting}
              onPress={onCancel}
              style={styles.actionBtn}
            />
            <Button
              testID="save-choice-confirm-btn"
              label={effectiveSubmit ? 'שמירה ושליחה' : isDraft ? 'שמירת טיוטה' : 'שמירה'}
              variant="primary"
              loading={submitting}
              disabled={submitting}
              onPress={() => onConfirm({ stage, submit: effectiveSubmit })}
              style={styles.actionBtn}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: statusColors.overlayBackdrop,
  },
  dialog: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: colors.surface1,
    borderRadius: radii.lg,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.hairline,
    ...shadows.level3,
    gap: spacing.md,
  },
  title: {
    fontSize: typeScale.step2,
    ...fontStyles.heading,
    color: colors.ink,
    textAlign: 'left',
  },
  questionBlock: {
    gap: spacing.sm,
  },
  legend: {
    fontSize: typeScale.stepMinus1,
    ...fontStyles.bodyBold,
    color: colors.ink2,
    textAlign: 'left',
    includeFontPadding: false,
  },
  optionsGrid: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  optionCard: {
    flex: 1,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: colors.hairlineStrong,
    backgroundColor: colors.surface1,
    gap: 4,
  },
  optionCardSelected: {
    borderColor: colors.primaryDark,
    backgroundColor: statusColors.approvedBg,
  },
  optionCardDisabled: {
    opacity: 0.6,
    borderStyle: 'dashed',
    borderColor: colors.caution,
    backgroundColor: colors.surface0,
  },
  optionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  optionTitle: {
    fontSize: typeScale.step0,
    ...fontStyles.bodyBold,
    color: colors.ink,
    textAlign: 'left',
    includeFontPadding: false,
  },
  optionSubtitle: {
    fontSize: typeScale.stepMinus1,
    ...fontStyles.body,
    color: colors.ink3,
    textAlign: 'left',
    paddingStart: 22,
    includeFontPadding: false,
  },
  optionSubtitleDraft: {
    color: statusColors.pendingText,
    ...fontStyles.bodyBold,
  },
  completeLinkWrap: {
    marginTop: spacing.xs,
    alignSelf: 'flex-start',
  },
  completeLinkText: {
    fontSize: typeScale.stepMinus1,
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
    textDecorationLine: 'underline',
  },
  summaryBox: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surface0,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  summaryBoxWarn: {
    backgroundColor: colors.neutral,
    borderColor: colors.caution,
  },
  summaryText: {
    fontSize: typeScale.stepMinus1,
    ...fontStyles.body,
    color: colors.ink2,
    lineHeight: 20,
    textAlign: 'left',
  },
  summaryBold: {
    ...fontStyles.bodyBold,
    color: colors.ink,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  actionBtn: {
    flex: 1,
  },
});
