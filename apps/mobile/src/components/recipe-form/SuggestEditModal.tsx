import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, fontStyles, radii, spacing, typeScale } from '@/theme';
import { Button, ConfirmDialog, EmptyState, ModalSheet, useToast } from '@/components/ui';
import { useSession } from '@/context/SessionContext';
import { captureError } from '@/services/logger';
import { RecipeEditSuggestionService } from '@/services/recipes/recipe-edit-suggestion-service';
import { RecipeService, type RecipeDoc } from '@/services/recipes/recipe-service';
import { RecipeForm, type RecipeFormCollectedData, type RecipeFormHandle } from './RecipeForm';

export interface SuggestEditModalProps {
  visible: boolean;
  recipeId: string | null;
  onClose: () => void;
  onSubmitted?: (suggestionId: string) => void;
}

export function SuggestEditModal({
  visible,
  recipeId,
  onClose,
  onSubmitted,
}: SuggestEditModalProps) {
  const { user, profile } = useSession();
  const { showToast } = useToast();

  const formRef = useRef<RecipeFormHandle | null>(null);
  const [recipe, setRecipe] = useState<RecipeDoc | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [note, setNote] = useState('');
  const [formDirty, setFormDirty] = useState(false);
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);

  useEffect(() => {
    setFormDirty(false);
    setDiscardConfirmOpen(false);
    if (!visible || !recipeId) {
      setRecipe(null);
      setLoadError(null);
      setNote('');
      return;
    }

    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    RecipeService.getById(recipeId)
      .then((doc) => {
        if (cancelled) return;
        if (!doc) {
          setLoadError('המתכון לא נמצא.');
        } else {
          setRecipe(doc);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        captureError(err, { service: 'suggest-edit-modal', op: 'loadRecipe', recipeId });
        setLoadError('לא הצלחנו לטעון את המתכון. נסו שוב.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [visible, recipeId]);

  const handleForceClose = useCallback(() => {
    if (submitting) return;
    setNote('');
    setFormDirty(false);
    setDiscardConfirmOpen(false);
    onClose();
  }, [submitting, onClose]);

  const handleClose = useCallback(() => {
    if (submitting) return;
    if (discardConfirmOpen) {
      setDiscardConfirmOpen(false);
      return;
    }
    if (formDirty || note.trim().length > 0) {
      setDiscardConfirmOpen(true);
      return;
    }
    handleForceClose();
  }, [submitting, discardConfirmOpen, formDirty, note, handleForceClose]);

  const handleSubmit = useCallback(
    async (collected: RecipeFormCollectedData) => {
      if (!recipeId) return;
      if (!user?.uid) {
        showToast('עליך להתחבר כדי להציע עריכה', 'error');
        return;
      }

      setSubmitting(true);
      try {
        const {
          images,
          imagesToDelete: _ignoredImgDel,
          mediaItemsOrdered,
          mediaToDelete: _ignoredMediaDel,
          directPublish: _ignoredDirect,
          ...contentSnapshot
        } = collected;

        const suggestedByName = profile?.fullName || user.displayName || user.email || '';

        const { suggestionId } = await RecipeEditSuggestionService.create({
          recipeId,
          suggestedBy: user.uid,
          suggestedByName,
          proposedChanges: {
            ...contentSnapshot,
            images,
          },
          mediaItemsOrdered,
          note: note.trim(),
        });

        showToast('הצעת העריכה נשלחה לאישור המנהל!', 'success');
        setNote('');
        setFormDirty(false);
        setDiscardConfirmOpen(false);
        onSubmitted?.(suggestionId);
        onClose();
      } catch (err) {
        captureError(err, { service: 'suggest-edit-modal', op: 'create', recipeId });
        showToast('לא הצלחנו לשלוח את הצעת העריכה. נסו שוב.', 'error');
      } finally {
        setSubmitting(false);
      }
    },
    [recipeId, user, profile, note, showToast, onSubmitted, onClose],
  );

  const hasUnsavedChanges = formDirty || note.trim().length > 0;

  const footerNode =
    recipe && !loading && !loadError ? (
      <View style={styles.actionBar}>
        <TextInput
          testID="suggest-edit-note"
          editable={!submitting}
          value={note}
          onChangeText={setNote}
          placeholder="הערה למנהל (אופציונלי)"
          placeholderTextColor={colors.ink4}
          style={styles.noteInput}
        />
        <View style={styles.actionButtonsRow}>
          <Button
            testID="suggest-edit-clear-btn"
            label="איפוס"
            variant="secondary"
            size="sm"
            disabled={submitting}
            onPress={() => formRef.current?.requestClear()}
            style={styles.resetBtn}
          />
          <Button
            testID="suggest-edit-submit-btn"
            label="שלח לאישור"
            variant="primary"
            size="sm"
            loading={submitting}
            onPress={() => formRef.current?.submit()}
            style={styles.submitBtn}
          />
        </View>
      </View>
    ) : undefined;

  return (
    <>
      <ModalSheet
        visible={visible}
        testID="suggest-edit-modal"
        closeTestID="suggest-edit-close-btn"
        title="הצע עריכה למתכון"
        subtitle={
          recipe
            ? `${recipe.name} · השינויים יישלחו לאישור מנהל`
            : 'השינויים שלך יישלחו לאישור מנהל לפני שיופיעו במתכון.'
        }
        headerTone="surface2"
        footerTone="surface1"
        footer={footerNode}
        size="full"
        expandable
        initialHeightRatio={0.92}
        scrollable={false}
        bodyPadding={false}
        swipeToDismiss={!submitting && !hasUnsavedChanges}
        onClose={handleClose}
      >
        <View style={styles.body}>
          {loading ? (
            <View style={styles.centerState}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={styles.loadingText}>טוען את פרטי המתכון...</Text>
            </View>
          ) : loadError ? (
            <EmptyState
              icon="alert-circle-outline"
              title="שגיאה בטעינה"
              subtitle={loadError}
              actionLabel="סגור"
              onAction={handleClose}
            />
          ) : recipe ? (
            <RecipeForm
              ref={formRef}
              initialRecipe={recipe}
              excludeRecipeId={recipeId}
              showAiImport={false}
              showPreviewToggle={false}
              hideActions
              submitting={submitting}
              onDirtyChange={setFormDirty}
              onSubmit={handleSubmit}
              onClear={() => setNote('')}
            />
          ) : null}
        </View>
      </ModalSheet>

      <ConfirmDialog
        visible={discardConfirmOpen}
        title="שינויים לא נשמרו"
        message="יש לך שינויים שלא נשמרו שיאבדו. האם לסגור בלי לשמור?"
        confirmLabel="סגור בלי לשמור"
        cancelLabel="המשך עריכה"
        destructive
        onConfirm={handleForceClose}
        onCancel={() => setDiscardConfirmOpen(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  body: {
    flex: 1,
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  loadingText: {
    fontSize: typeScale.step0,
    ...fontStyles.bodyMedium,
    color: colors.ink3,
  },
  actionBar: {
    gap: spacing.sm,
  },
  noteInput: {
    backgroundColor: colors.surface0,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    fontSize: typeScale.stepMinus1,
    ...fontStyles.body,
    color: colors.ink,
    textAlign: 'right',
  },
  actionButtonsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  resetBtn: {
    flex: 1,
  },
  submitBtn: {
    flex: 2,
  },
});
