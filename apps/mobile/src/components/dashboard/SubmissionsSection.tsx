import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CATEGORY_MAP, STAGE } from '@cookbook/core/recipe-model';
import { colors, fontStyles, radii, spacing, typeScale } from '@/theme';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  ModalSheet,
  PressableScale,
  useToast,
} from '@/components/ui';
import {
  FullscreenMediaModal,
  RecipeContent,
  type FullscreenMediaItem,
  type RecipeContentRecipe,
} from '@/components/recipe-detail';
import { captureError } from '@/services/logger';
import type { RecipeDoc } from '@/services/recipes/recipe-service';
import {
  RecipeSubmissionService,
  type PendingSubmissionRow,
} from '@/services/recipes/recipe-submission-service';
import { UserService, type UserProfileDoc } from '@/services/users/user-service';

export interface SubmissionsSectionProps {
  items: PendingSubmissionRow[];
  usersById: Record<string, UserProfileDoc>;
  allRecipesById?: Record<string, RecipeDoc>;
  loading: boolean;
  managerUid: string;
  onMutated: () => void | Promise<void>;
}

function toDateObj(ts: any): Date | null {
  if (!ts) return null;
  if (typeof ts.toDate === 'function') return ts.toDate();
  if (typeof ts.seconds === 'number') return new Date(ts.seconds * 1000);
  if (ts instanceof Date) return ts;
  const parsed = new Date(ts);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatShortDate(ts: any): string {
  const d = toDateObj(ts);
  if (!d) return '';
  return `${d.getDate()}.${d.getMonth() + 1}`;
}

export function SubmissionsSection({
  items,
  usersById,
  allRecipesById = {},
  loading,
  managerUid,
  onMutated,
}: SubmissionsSectionProps) {
  const { showToast } = useToast();
  const rejectDelayRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (rejectDelayRef.current) clearTimeout(rejectDelayRef.current);
    };
  }, []);

  const [expanded, setExpanded] = useState(() => items.length > 0);
  const autoExpandedRef = useRef(items.length > 0);
  const userToggledRef = useRef(false);

  useEffect(() => {
    if (items.length > 0 && !autoExpandedRef.current && !userToggledRef.current) {
      autoExpandedRef.current = true;
      setExpanded(true);
    }
  }, [items.length]);
  const [extraAuthors, setExtraAuthors] = useState<Record<string, UserProfileDoc | null>>({});
  const [busyRecipeId, setBusyRecipeId] = useState<string | null>(null);

  // Preview modal state (WYSIWYG RecipeContent + inline fullscreen media viewer)
  const [previewRow, setPreviewRow] = useState<PendingSubmissionRow | null>(null);
  const [previewServings, setPreviewServings] = useState(4);
  const [previewChecked, setPreviewChecked] = useState<Record<number, boolean>>({});
  const [fullscreenVisible, setFullscreenVisible] = useState(false);
  const [fullscreenItems, setFullscreenItems] = useState<FullscreenMediaItem[]>([]);
  const [fullscreenIndex, setFullscreenIndex] = useState(0);

  // Dual-mode rejection modals
  const [rejectNoteTarget, setRejectNoteTarget] = useState<PendingSubmissionRow | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectValidationError, setRejectValidationError] = useState<string | null>(null);
  const [rejectSubmitting, setRejectSubmitting] = useState(false);

  const [discardTarget, setDiscardTarget] = useState<PendingSubmissionRow | null>(null);
  const [discardSubmitting, setDiscardSubmitting] = useState(false);

  // Resolve any author UIDs not present in usersById so dual-mode rejection always knows exact role
  useEffect(() => {
    const missingUids = Array.from(
      new Set(
        items
          .map((row) => row.recipe?.authorId || row.authorId)
          .filter(
            (uid): uid is string =>
              typeof uid === 'string' &&
              uid.length > 0 &&
              !(uid in usersById) &&
              !(uid in extraAuthors),
          ),
      ),
    );
    if (missingUids.length === 0) return;

    let cancelled = false;
    Promise.all(
      missingUids.map(async (uid) => {
        const doc = await UserService.get(uid).catch(() => null);
        return [uid, doc] as const;
      }),
    ).then((entries) => {
      if (cancelled) return;
      setExtraAuthors((prev) => {
        const next = { ...prev };
        for (const [uid, doc] of entries) {
          next[uid] = doc;
        }
        return next;
      });
    });

    return () => {
      cancelled = true;
    };
  }, [items, usersById, extraAuthors]);

  // Reset interactive preview state when opening/switching a pending submission
  useEffect(() => {
    if (!previewRow?.recipe) {
      setFullscreenVisible(false);
      setFullscreenItems([]);
      setFullscreenIndex(0);
      setPreviewChecked({});
      return;
    }
    const baseServings = Number(previewRow.recipe.servings) || 4;
    setPreviewServings(baseServings);
    setPreviewChecked({});
    setFullscreenVisible(false);
  }, [previewRow]);

  const handleTogglePreviewIngredient = useCallback((idx: number) => {
    setPreviewChecked((prev) => ({ ...prev, [idx]: !prev[idx] }));
  }, []);

  const handleOpenPreviewFullscreen = useCallback((index: number, media: FullscreenMediaItem[]) => {
    if (!media.length) return;
    setFullscreenItems(media);
    setFullscreenIndex(index);
    setFullscreenVisible(true);
  }, []);

  const handleClosePreview = useCallback(() => {
    if (fullscreenVisible) {
      setFullscreenVisible(false);
      return;
    }
    setPreviewRow(null);
  }, [fullscreenVisible]);

  const getAuthorDoc = useCallback(
    (row: PendingSubmissionRow): UserProfileDoc | null => {
      const uid = row.recipe?.authorId || row.authorId;
      if (!uid) return null;
      return usersById[uid] ?? extraAuthors[uid] ?? null;
    },
    [usersById, extraAuthors],
  );

  const getAuthorName = useCallback(
    (row: PendingSubmissionRow): string => {
      const author = getAuthorDoc(row);
      return author?.fullName || author?.email || row.authorName || 'משתמש לא ידוע';
    },
    [getAuthorDoc],
  );

  const getRejectMode = useCallback(
    (row: PendingSubmissionRow): 'note' | 'discard' => {
      const author = getAuthorDoc(row);
      return author?.role === 'user' ? 'discard' : 'note';
    },
    [getAuthorDoc],
  );

  const handleApprove = useCallback(
    async (row: PendingSubmissionRow) => {
      const recipeId = row.recipe?.id || row.recipeId || row.id;
      if (!recipeId || busyRecipeId) return;
      setBusyRecipeId(recipeId);
      try {
        await RecipeSubmissionService.approve(recipeId, managerUid);
        setPreviewRow(null);
        showToast(
          `״${row.recipe?.name || row.recipeName || 'המתכון'}״ נוסף לספר המשפחתי`,
          'success',
        );
        await onMutated();
      } catch (err) {
        captureError(err, { service: 'dashboard', op: 'approveSubmission', recipeId });
        showToast('אישור המתכון נכשל. נסו שוב.', 'error');
      } finally {
        setBusyRecipeId(null);
      }
    },
    [busyRecipeId, managerUid, onMutated, showToast],
  );

  const openRejectFlow = useCallback(
    async (row: PendingSubmissionRow, opts?: { fromPreview?: boolean }) => {
      const wasPreviewOpen = Boolean(opts?.fromPreview);
      if (wasPreviewOpen) {
        setPreviewRow(null);
      }

      // Ensure we know the author's exact role even if users list is still loading
      let author = getAuthorDoc(row);
      const authorId = row.recipe?.authorId || row.authorId;
      if (!author && authorId) {
        author = await UserService.get(authorId).catch(() => null);
        if (author) {
          setExtraAuthors((prev) => ({ ...prev, [authorId]: author }));
        }
      }

      const mode: 'note' | 'discard' = author?.role === 'user' ? 'discard' : 'note';
      const openTarget = () => {
        if (mode === 'discard') {
          setDiscardTarget(row);
        } else {
          setRejectReason('');
          setRejectValidationError(null);
          setRejectNoteTarget(row);
        }
      };

      if (wasPreviewOpen) {
        if (rejectDelayRef.current) clearTimeout(rejectDelayRef.current);
        rejectDelayRef.current = setTimeout(openTarget, 240);
      } else {
        openTarget();
      }
    },
    [getAuthorDoc],
  );

  const handleConfirmRejectWithNote = useCallback(async () => {
    if (!rejectNoteTarget || rejectSubmitting) return;
    const trimmed = rejectReason.trim();
    if (!trimmed) {
      setRejectValidationError('יש להזין סיבת דחייה לפני דחיית המתכון');
      return;
    }

    const recipeId =
      rejectNoteTarget.recipe?.id || rejectNoteTarget.recipeId || rejectNoteTarget.id;
    setRejectSubmitting(true);
    setRejectValidationError(null);
    try {
      await RecipeSubmissionService.reject(recipeId, managerUid, trimmed);
      setRejectNoteTarget(null);
      setRejectReason('');
      showToast('המתכון נדחה וההערה נשלחה למחבר', 'success');
      await onMutated();
    } catch (err) {
      captureError(err, { service: 'dashboard', op: 'rejectSubmission', recipeId });
      showToast('דחיית המתכון נכשלה. נסו שוב.', 'error');
    } finally {
      setRejectSubmitting(false);
    }
  }, [rejectNoteTarget, rejectSubmitting, rejectReason, managerUid, onMutated, showToast]);

  const handleConfirmDiscard = useCallback(async () => {
    if (!discardTarget || discardSubmitting) return;
    const recipeId = discardTarget.recipe?.id || discardTarget.recipeId || discardTarget.id;
    setDiscardSubmitting(true);
    try {
      await RecipeSubmissionService.discard(recipeId);
      setDiscardTarget(null);
      showToast('המתכון נדחה ונמחק', 'success');
      await onMutated();
    } catch (err) {
      captureError(err, { service: 'dashboard', op: 'discardSubmission', recipeId });
      showToast('מחיקת ההצעה נכשלה. נסו שוב.', 'error');
    } finally {
      setDiscardSubmitting(false);
    }
  }, [discardTarget, discardSubmitting, onMutated, showToast]);

  const previewMeta = useMemo(() => {
    if (!previewRow?.recipe) return null;
    const recipe = previewRow.recipe;
    const mainIngredient =
      typeof recipe.mainIngredient === 'string' ? recipe.mainIngredient.trim() : '';
    const tags: string[] = Array.isArray(recipe.tags)
      ? recipe.tags.map((t: any) => String(t ?? '').trim()).filter(Boolean)
      : [];
    const relatedRecipes: Array<{ id: string; name: string }> = Array.isArray(recipe.relatedRecipes)
      ? recipe.relatedRecipes
          .map((rid: any) => String(rid ?? '').trim())
          .filter(Boolean)
          .map((rid: string) => ({ id: rid, name: allRecipesById[rid]?.name || rid }))
      : [];

    return {
      authorName: getAuthorName(previewRow),
      sentDate: formatShortDate(
        previewRow.resubmittedAt || previewRow.submittedAt || previewRow.createdAt,
      ),
      untested: recipe.stage === STAGE.TO_TRY,
      resubmitted: Boolean(previewRow.resubmittedAt),
      rejectMode: getRejectMode(previewRow),
      mainIngredient,
      tags,
      relatedRecipes,
      hasExtraMeta: Boolean(mainIngredient) || tags.length > 0 || relatedRecipes.length > 0,
    };
  }, [previewRow, getAuthorName, getRejectMode, allRecipesById]);

  const previewContentRecipe = useMemo<RecipeContentRecipe | null>(() => {
    if (!previewRow?.recipe) return null;
    const r = previewRow.recipe;
    return {
      id: r.id || previewRow.recipeId || previewRow.id,
      name: r.name || previewRow.recipeName || '',
      category: r.category,
      description: r.description,
      attribution: r.attribution,
      difficulty: r.difficulty,
      prepTime: r.prepTime,
      waitTime: r.waitTime,
      servings: r.servings,
      servingsUnit: r.servingsUnit,
      ingredients: r.ingredients,
      ingredientSections: r.ingredientSections,
      instructions: r.instructions,
      stages: r.stages,
      mediaInstructions: r.mediaInstructions,
      comments: r.comments,
      images: r.images,
    };
  }, [previewRow]);

  return (
    <View testID="dashboard-panel-submissions" collapsable={false}>
      <Card style={styles.sectionCard}>
        {/* Accordion Header */}
        <View style={styles.sectionHeader}>
          <PressableScale
            testID="dashboard-section-submissions"
            variant="button"
            onPress={() => {
              userToggledRef.current = true;
              setExpanded((prev) => !prev);
            }}
            accessibilityRole="button"
            accessibilityState={{ expanded }}
            style={styles.sectionToggle}
          >
            <View style={styles.sectionTitleGroup}>
              <Ionicons name="checkmark-done-circle-outline" size={20} color={colors.primaryDark} />
              <Text style={styles.sectionTitle}>מתכונים ממתינים לאישור</Text>
              <Badge label={String(items.length)} tone={items.length > 0 ? 'warning' : 'neutral'} />
            </View>
            <Ionicons
              name={expanded ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={colors.ink3}
            />
          </PressableScale>
        </View>

        {expanded ? (
          <View style={styles.sectionBody}>
            {loading && items.length === 0 ? (
              <View style={styles.loadingRow}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.emptyText}>טוען מתכונים ממתינים...</Text>
              </View>
            ) : items.length === 0 ? (
              <Text style={styles.emptyText}>אין מתכונים הממתינים לאישור</Text>
            ) : (
              <View style={styles.list}>
                {items.map((row) => {
                  const recipe = row.recipe || {};
                  const recipeId = recipe.id || row.recipeId || row.id;
                  const categoryLabel = CATEGORY_MAP[recipe.category] || recipe.category || '—';
                  const authorName = getAuthorName(row);
                  const sentDate = formatShortDate(
                    row.resubmittedAt || row.submittedAt || row.createdAt,
                  );
                  const isUntested = recipe.stage === STAGE.TO_TRY;
                  const isResubmitted = Boolean(row.resubmittedAt);
                  const isBusy = busyRecipeId === recipeId;

                  return (
                    <View
                      key={recipeId}
                      testID={`submission-item-${recipeId}`}
                      collapsable={false}
                      style={styles.itemRow}
                    >
                      <Pressable
                        onPress={() => setPreviewRow(row)}
                        accessibilityRole="button"
                        accessibilityLabel={`תצוגה מקדימה של ${recipe.name || row.recipeName || recipeId}`}
                        style={({ pressed }) => [
                          styles.itemHeader,
                          pressed && styles.itemHeaderPressed,
                        ]}
                      >
                        <View style={styles.itemTitleCol}>
                          <Text style={styles.itemName} numberOfLines={2}>
                            {recipe.name || row.recipeName || recipeId}
                          </Text>
                          {isUntested || isResubmitted ? (
                            <View style={styles.flagsRow}>
                              {isUntested ? <Badge label="עוד לא נוסה" tone="warning" /> : null}
                              {isResubmitted ? <Badge label="הגשה חוזרת" tone="neutral" /> : null}
                            </View>
                          ) : null}
                          <Text style={styles.itemMeta} numberOfLines={2}>
                            {[categoryLabel, authorName, sentDate].filter(Boolean).join(' · ')}
                          </Text>
                        </View>
                        <Ionicons name="chevron-back" size={18} color={colors.ink3} />
                      </Pressable>

                      <View style={styles.itemActions}>
                        <Button
                          label="הצג"
                          variant="outline"
                          size="sm"
                          disabled={isBusy}
                          onPress={() => setPreviewRow(row)}
                          style={styles.actionBtn}
                        />
                        <Button
                          testID={`submission-approve-${recipeId}`}
                          label="אשר"
                          variant="primary"
                          size="sm"
                          loading={isBusy}
                          disabled={Boolean(busyRecipeId && !isBusy)}
                          onPress={() => {
                            void handleApprove(row);
                          }}
                          style={styles.actionBtn}
                        />
                        <Button
                          testID={`submission-reject-${recipeId}`}
                          label="דחה"
                          variant="danger"
                          size="sm"
                          disabled={Boolean(busyRecipeId)}
                          onPress={() => {
                            void openRejectFlow(row);
                          }}
                          style={styles.actionBtn}
                        />
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        ) : null}
      </Card>

      {/* Full WYSIWYG Recipe Approval Preview Bottom Sheet */}
      <ModalSheet
        visible={Boolean(previewRow)}
        title="סקירת מתכון לאישור"
        subtitle={
          previewMeta
            ? [
                `הוגש על ידי ${previewMeta.authorName}`,
                previewMeta.sentDate ? `ב־${previewMeta.sentDate}` : '',
              ]
                .filter(Boolean)
                .join(' ')
            : undefined
        }
        headerTone="surface2"
        footerTone="surface1"
        size="full"
        expandable
        initialHeightRatio={0.86}
        scrollable
        onClose={handleClosePreview}
        footer={
          previewRow ? (
            <View style={styles.previewFooterInner}>
              <Text style={styles.reviewFooterNote}>
                באישור המתכון יתפרסם בספר המשפחתי ויישאר גם בספרייה של מי ששלח אותו.
              </Text>
              <View style={styles.previewToolbar}>
                <Button
                  label={previewMeta?.rejectMode === 'discard' ? 'דחייה ומחיקה' : 'דחה'}
                  variant="danger"
                  onPress={() => {
                    void openRejectFlow(previewRow, { fromPreview: true });
                  }}
                  style={styles.toolbarBtn}
                />
                <Button
                  label="אשר ופרסם"
                  variant="primary"
                  loading={Boolean(busyRecipeId)}
                  onPress={() => {
                    void handleApprove(previewRow);
                  }}
                  style={styles.toolbarBtn}
                />
              </View>
            </View>
          ) : undefined
        }
      >
        <View style={styles.previewBody}>
          {previewMeta && (previewMeta.untested || previewMeta.resubmitted) ? (
            <View style={styles.reviewBannerBadges}>
              {previewMeta.untested ? <Badge label="עוד לא נוסה" tone="warning" /> : null}
              {previewMeta.resubmitted ? <Badge label="הגשה חוזרת" tone="neutral" /> : null}
            </View>
          ) : null}

          {/* Full 1:1 WYSIWYG Recipe Detail (all images, prep/wait/servings, attribution, step media, comments) */}
          {previewContentRecipe ? (
            <RecipeContent
              recipe={previewContentRecipe}
              role="manager"
              servings={previewServings}
              onChangeServings={setPreviewServings}
              checkedIngredients={previewChecked}
              onToggleIngredient={handleTogglePreviewIngredient}
              activeStepIndex={0}
              onSelectStep={() => {}}
              cookMode={false}
              onToggleCookMode={() => {}}
              onOpenFullscreen={handleOpenPreviewFullscreen}
              hideCookMode
              servingsTestIDPrefix="submission-preview"
            />
          ) : null}

          {/* Review-Only Extra Metadata (fields hidden on Recipe Detail: mainIngredient, tags, relatedRecipes) */}
          {previewMeta?.hasExtraMeta ? (
            <View style={styles.extraMetaCard}>
              <Text style={styles.extraMetaHeading}>פרטי סיווג וקישורים</Text>

              {previewMeta.mainIngredient ? (
                <View style={styles.extraMetaRow}>
                  <Text style={styles.extraMetaLabel}>רכיב עיקרי:</Text>
                  <Text style={styles.extraMetaValue}>{previewMeta.mainIngredient}</Text>
                </View>
              ) : null}

              {previewMeta.tags.length > 0 ? (
                <View style={styles.extraMetaBlock}>
                  <Text style={styles.extraMetaLabel}>תגיות:</Text>
                  <View style={styles.extraMetaBadges}>
                    {previewMeta.tags.map((tag) => (
                      <Badge key={tag} label={tag} tone="neutral" />
                    ))}
                  </View>
                </View>
              ) : null}

              {previewMeta.relatedRecipes.length > 0 ? (
                <View style={styles.extraMetaBlock}>
                  <Text style={styles.extraMetaLabel}>מתכונים קשורים:</Text>
                  <View style={styles.extraMetaBadges}>
                    {previewMeta.relatedRecipes.map((rel) => (
                      <Badge key={rel.id} label={rel.name} tone="neutral" />
                    ))}
                  </View>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      </ModalSheet>

      <FullscreenMediaModal
        visible={fullscreenVisible}
        items={fullscreenItems}
        initialIndex={fullscreenIndex}
        onClose={() => setFullscreenVisible(false)}
      />

      {/* Dual-Mode Reject #1: Family / Manager Author -> Mandatory Rejection Note */}
      <ModalSheet
        visible={Boolean(rejectNoteTarget)}
        title={`לדחות את ״${rejectNoteTarget?.recipe?.name || 'המתכון'}״?`}
        scrollable={false}
        onClose={() => {
          if (rejectSubmitting) return;
          setRejectNoteTarget(null);
          setRejectReason('');
          setRejectValidationError(null);
        }}
      >
        <View style={styles.rejectBody}>
          <Text style={styles.rejectSubtitle}>
            ההערה תופיע בעמוד המתכון. המתכון נשאר פרטי ולא נמחק.
          </Text>

          <Text style={styles.fieldLabel}>מה צריך לתקן?</Text>
          <TextInput
            testID="reject-reason-input"
            value={rejectReason}
            onChangeText={(text) => {
              setRejectReason(text);
              if (rejectValidationError && text.trim()) {
                setRejectValidationError(null);
              }
            }}
            placeholder="כתבו כאן מה צריך לתקן לפני שליחה חוזרת..."
            placeholderTextColor={colors.ink4}
            multiline
            numberOfLines={4}
            editable={!rejectSubmitting}
            textAlignVertical="top"
            style={[styles.rejectInput, Boolean(rejectValidationError) && styles.rejectInputError]}
          />
          <Text style={styles.fieldHint}>חובה · כדי שיהיה ברור מה לתקן לפני שליחה חוזרת</Text>

          {rejectValidationError ? (
            <Text testID="reject-validation-error" style={styles.validationError}>
              {rejectValidationError}
            </Text>
          ) : null}

          <View style={styles.rejectActions}>
            <Button
              label="ביטול"
              variant="secondary"
              disabled={rejectSubmitting}
              onPress={() => {
                setRejectNoteTarget(null);
                setRejectReason('');
                setRejectValidationError(null);
              }}
              style={styles.rejectActionBtn}
            />
            <Button
              testID="reject-confirm-btn"
              label="דחייה ושליחת הערה"
              variant="danger"
              loading={rejectSubmitting}
              onPress={() => {
                void handleConfirmRejectWithNote();
              }}
              style={[styles.rejectActionBtn, !rejectReason.trim() && styles.rejectBtnSubdued]}
            />
          </View>
        </View>
      </ModalSheet>

      {/* Dual-Mode Reject #2: Plain User Author -> Discard & Delete Confirmation */}
      <ConfirmDialog
        visible={Boolean(discardTarget)}
        title={`לדחות ולמחוק את ״${discardTarget?.recipe?.name || 'המתכון'}״?`}
        message="המתכון נשלח ממשתמש בלי ספרייה פרטית, ולכן הוא יימחק יחד עם התמונות שלו."
        confirmLabel="דחייה ומחיקה"
        cancelLabel="ביטול"
        destructive
        loading={discardSubmitting}
        confirmTestID="discard-confirm-btn"
        onConfirm={() => {
          void handleConfirmDiscard();
        }}
        onCancel={() => {
          if (!discardSubmitting) setDiscardTarget(null);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  sectionCard: {
    padding: 0,
    overflow: 'hidden',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  sectionToggle: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  sectionTitleGroup: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minWidth: 0,
  },
  sectionTitle: {
    ...fontStyles.heading,
    fontSize: typeScale.step1,
    color: colors.ink,
    textAlign: 'left',
    flexShrink: 1,
  },
  sectionBody: {
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  emptyText: {
    ...fontStyles.body,
    fontSize: typeScale.stepMinus1,
    color: colors.ink3,
    textAlign: 'left',
  },
  list: {
    gap: spacing.sm,
  },
  itemRow: {
    backgroundColor: colors.surface0,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: spacing.md,
    gap: spacing.sm,
  },
  itemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    borderRadius: radii.sm,
  },
  itemHeaderPressed: {
    opacity: 0.72,
  },
  itemTitleCol: {
    flex: 1,
    gap: 4,
    minWidth: 0,
  },
  itemName: {
    ...fontStyles.bodyBold,
    fontSize: typeScale.step0,
    color: colors.ink,
    textAlign: 'left',
  },
  flagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  itemMeta: {
    ...fontStyles.body,
    fontSize: typeScale.stepMinus1,
    color: colors.ink3,
    textAlign: 'left',
  },
  itemActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  actionBtn: {
    flex: 1,
  },
  previewBody: {
    gap: spacing.md,
    paddingBottom: spacing.md,
  },
  reviewBannerBadges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  extraMetaCard: {
    backgroundColor: colors.surface1,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: spacing.md,
    gap: spacing.sm,
  },
  extraMetaHeading: {
    ...fontStyles.bodyBold,
    fontSize: typeScale.step0,
    color: colors.ink,
    textAlign: 'left',
  },
  extraMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flexWrap: 'wrap',
  },
  extraMetaBlock: {
    gap: 6,
  },
  extraMetaLabel: {
    ...fontStyles.bodyBold,
    fontSize: typeScale.stepMinus1,
    color: colors.ink3,
    textAlign: 'left',
  },
  extraMetaValue: {
    ...fontStyles.body,
    fontSize: typeScale.stepMinus1,
    color: colors.ink,
    textAlign: 'left',
  },
  extraMetaBadges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  previewFooterInner: {
    gap: spacing.sm,
  },
  reviewFooterNote: {
    ...fontStyles.body,
    fontSize: 12,
    color: colors.ink3,
    textAlign: 'left',
    lineHeight: 17,
  },
  previewToolbar: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  toolbarBtn: {
    flex: 1,
  },
  rejectBody: {
    gap: spacing.sm,
    paddingBottom: spacing.md,
  },
  rejectSubtitle: {
    ...fontStyles.body,
    fontSize: typeScale.stepMinus1,
    color: colors.ink2,
    lineHeight: 20,
    textAlign: 'left',
  },
  fieldLabel: {
    ...fontStyles.bodyBold,
    fontSize: typeScale.step0,
    color: colors.ink,
    textAlign: 'left',
    marginTop: spacing.xs,
  },
  rejectInput: {
    backgroundColor: colors.surface1,
    borderWidth: 1.5,
    borderColor: colors.hairlineStrong,
    borderRadius: radii.md,
    padding: spacing.md,
    minHeight: 108,
    ...fontStyles.body,
    fontSize: typeScale.step0,
    color: colors.ink,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  rejectInputError: {
    borderColor: colors.secondary,
  },
  fieldHint: {
    ...fontStyles.body,
    fontSize: 12,
    color: colors.ink3,
    textAlign: 'left',
  },
  validationError: {
    ...fontStyles.bodyMedium,
    fontSize: typeScale.stepMinus1,
    color: colors.secondary,
    textAlign: 'left',
  },
  rejectActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  rejectActionBtn: {
    flex: 1,
  },
  rejectBtnSubdued: {
    opacity: 0.65,
  },
});
