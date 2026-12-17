import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { STAGE } from '@cookbook/core/recipe-model';
import { getRecipeCompleteness } from '@cookbook/core/recipe-utils/recipe-data-utils';
import { colors, fontStyles, radii, shadows, spacing, typeScale } from '@/theme';
import { Button, ConfirmDialog, EmptyState, StackHeader, useToast } from '@/components/ui';
import {
  RecipeForm,
  RecipeImportModal,
  SaveChoiceModal,
  type RecipeFormCollectedData,
  type RecipeFormHandle,
  type SaveChoiceResult,
} from '@/components/recipe-form';
import { useSession } from '@/context/SessionContext';
import { useKeyboardVisible } from '@/hooks/useKeyboardVisible';
import { useShareIntent } from '@/hooks/useShareIntent';
import { captureError } from '@/services/logger';
import {
  createRecipeAtomic,
  updateRecipeWithAssets,
} from '@/services/recipes/recipe-edit-suggestion-service';
import {
  mapExtractedDataToForm,
  type ExtractedRecipeData,
  type RecipeImportMode,
} from '@/services/recipes/recipe-import-service';
import { IMPORT_JOB_STATUS, ImportJobsService } from '@/services/recipes/import-jobs-service';
import { RecipeService, type RecipeDoc } from '@/services/recipes/recipe-service';
import { RecipeSubmissionService } from '@/services/recipes/recipe-submission-service';

function firstParam(val?: string | string[]): string {
  if (Array.isArray(val)) return String(val[0] || '').trim();
  return typeof val === 'string' ? val.trim() : '';
}

export default function ProposeRecipeScreen() {
  const keyboardVisible = useKeyboardVisible();
  const { user, profile, isAuthenticated, isApproved, loading: sessionLoading } = useSession();
  const { showToast } = useToast();
  const navigation = useNavigation();

  const params = useLocalSearchParams<{
    editId?: string | string[];
    resubmit?: string | string[];
    highlightMissing?: string | string[];
    importJobId?: string | string[];
    manual?: string | string[];
    openImport?: string | string[];
    importUrl?: string | string[];
    url?: string | string[];
    importImage?: string | string[];
    sharedText?: string | string[];
    shareSeq?: string | string[];
  }>();

  const editId = firstParam(params.editId);
  const isResubmit = firstParam(params.resubmit) === 'true';
  const shouldHighlightMissing = firstParam(params.highlightMissing) === '1';
  const importJobId = firstParam(params.importJobId);
  const isManualFallback = firstParam(params.manual) === '1';
  const shouldOpenImport = firstParam(params.openImport) === '1';
  const isEditMode = Boolean(editId);

  const formRef = useRef<RecipeFormHandle | null>(null);
  const allowLeaveRef = useRef(false);
  const pendingNavActionRef = useRef<any>(null);
  const activeImportJobIdRef = useRef<string | null>(null);
  const loadedImportJobKeyRef = useRef<string | null>(null);

  // Edit mode state
  const [editingRecipe, setEditingRecipe] = useState<RecipeDoc | null>(null);
  const [loadingEditRecipe, setLoadingEditRecipe] = useState(false);
  const [loadingImportJob, setLoadingImportJob] = useState(() =>
    Boolean(importJobId && !isEditMode),
  );
  const [editLoadError, setEditLoadError] = useState<string | null>(null);

  // Form / Modal state
  const [isDirty, setIsDirty] = useState(false);
  const [isPreview, setIsPreview] = useState(false);
  const [isImported, setIsImported] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Save Choice (approved & manager)
  const [saveChoiceOpen, setSaveChoiceOpen] = useState(false);
  const [pendingCreateData, setPendingCreateData] = useState<RecipeFormCollectedData | null>(null);

  // AI Import Modal
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importInitialMode, setImportInitialMode] = useState<RecipeImportMode>('image');
  const [importInitialUrl, setImportInitialUrl] = useState('');
  const [importInitialImages, setImportInitialImages] = useState<string[] | undefined>(undefined);
  const openedImportParamRef = useRef(false);

  useEffect(() => {
    if (shouldOpenImport && !isEditMode && !importJobId && !openedImportParamRef.current) {
      openedImportParamRef.current = true;
      setImportInitialMode('url');
      setImportInitialUrl('');
      setImportInitialImages(undefined);
      setImportModalOpen(true);
    }
  }, [shouldOpenImport, isEditMode, importJobId]);

  // Unsaved changes leave confirmation
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);

  // Active background import job being reviewed (for top discard banner + auto-consume)
  const [activeImportJobId, setActiveImportJobId] = useState<string | null>(null);
  const [discardImportOpen, setDiscardImportOpen] = useState(false);
  const [discardingImport, setDiscardingImport] = useState(false);

  // Native OS Share Target & Deep-Link Share Handoff
  const { pendingShare, clearPendingShare } = useShareIntent({
    importUrl: params.importUrl,
    url: params.url,
    importImage: params.importImage,
    sharedText: params.sharedText,
    shareSeq: params.shareSeq,
  });

  // Load existing recipe in Edit Mode (?editId=<id>&resubmit=true)
  useEffect(() => {
    if (!isEditMode || !isAuthenticated) {
      setEditingRecipe(null);
      setEditLoadError(null);
      setLoadingEditRecipe(false);
      return;
    }

    let cancelled = false;
    setLoadingEditRecipe(true);
    setEditLoadError(null);

    RecipeService.getById(editId)
      .then((doc) => {
        if (cancelled) return;
        if (!doc) {
          setEditLoadError('המתכון המבוקש לא נמצא.');
        } else {
          setEditingRecipe(doc);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        captureError(err, { service: 'propose-recipe', op: 'loadEditRecipe', recipeId: editId });
        setEditLoadError('לא הצלחנו לטעון את המתכון לעריכה. נסו שוב.');
      })
      .finally(() => {
        if (!cancelled) setLoadingEditRecipe(false);
      });

    return () => {
      cancelled = true;
    };
  }, [editId, isEditMode, isAuthenticated]);

  // Load background import job when opened via ?importJobId=<id> (from Library Inbox or Push tap)
  useEffect(() => {
    if (!importJobId || isEditMode) {
      setLoadingImportJob(false);
      return;
    }
    if (sessionLoading) {
      return;
    }
    if (!isAuthenticated || !user?.uid) {
      setLoadingImportJob(false);
      return;
    }
    const loadKey = `${importJobId}:${isManualFallback ? '1' : '0'}`;
    if (loadedImportJobKeyRef.current === loadKey) {
      setLoadingImportJob(false);
      return;
    }
    if (!isApproved) {
      loadedImportJobKeyRef.current = loadKey;
      setLoadingImportJob(false);
      showToast('ייבוא מתכון אוטומטי זמין למשתמשים מאושרים בלבד', 'info', 4000);
      return;
    }

    let cancelled = false;
    loadedImportJobKeyRef.current = loadKey;
    setLoadingImportJob(true);

    ImportJobsService.getJob(user.uid, importJobId)
      .then(async (job) => {
        if (cancelled) return;
        if (!job) {
          showToast('המתכון המיובא כבר נשמר או הוסר.', 'info', 3500);
          return;
        }

        if (job.status === IMPORT_JOB_STATUS.READY && job.extractedData) {
          const mapped = mapExtractedDataToForm(job.extractedData);
          const coverImage = job.coverImagePath
            ? await ImportJobsService.downloadCoverImage(job.coverImagePath)
            : null;
          if (cancelled) return;
          formRef.current?.populateFromExtracted(mapped, job.sourceUrl, { coverImage });
          activeImportJobIdRef.current = job.id;
          setActiveImportJobId(job.id);
          setIsImported(true);
          showToast('המתכון מוכן! עברו על הפרטים ושמרו.', 'success');
          return;
        }

        if (isManualFallback || job.status === IMPORT_JOB_STATUS.FAILED) {
          if (job.sourceUrl) {
            formRef.current?.populateFromExtracted(mapExtractedDataToForm({}), job.sourceUrl);
          }
          activeImportJobIdRef.current = job.id;
          setActiveImportJobId(job.id);
          showToast('מלאו את פרטי המתכון ידנית — הקישור כבר נשמר בטופס.', 'info', 4000);
          return;
        }

        // Still queued or processing
        showToast('המתכון עדיין בעיבוד — הוא יחכה לך בספרייה כשיהיה מוכן.', 'info', 4000);
        router.replace('/(tabs)/my-recipes');
      })
      .catch((err) => {
        if (cancelled) return;
        captureError(err, { service: 'propose-recipe', op: 'loadImportJob', importJobId });
        showToast('לא הצלחנו לטעון את המתכון המיובא. נסו שוב.', 'error', 4000);
      })
      .finally(() => {
        if (!cancelled) setLoadingImportJob(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    importJobId,
    isManualFallback,
    isEditMode,
    sessionLoading,
    isAuthenticated,
    isApproved,
    user?.uid,
    showToast,
  ]);

  // Consume incoming share intent / deep-link handoff
  useEffect(() => {
    if (!pendingShare || sessionLoading) return;
    if (!isAuthenticated) {
      return;
    }
    if (isEditMode) {
      clearPendingShare();
      return;
    }
    if (!isApproved) {
      showToast('ייבוא מתכון אוטומטי זמין למשתמשים מאושרים בלבד', 'info', 4000);
      clearPendingShare();
      return;
    }
    setImportInitialMode(pendingShare.mode);
    setImportInitialUrl(pendingShare.url || '');
    setImportInitialImages(pendingShare.imageUris);
    setImportModalOpen(true);
    clearPendingShare();
  }, [
    pendingShare,
    sessionLoading,
    isAuthenticated,
    isApproved,
    isEditMode,
    clearPendingShare,
    showToast,
  ]);

  // Leave-page dirty guard (שינויים לא נשמרו)
  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', (e: any) => {
      if (!isDirty || submitting || allowLeaveRef.current || !isAuthenticated) {
        return;
      }
      e.preventDefault();
      pendingNavActionRef.current = e.data.action;
      setLeaveConfirmOpen(true);
    });
    return unsubscribe;
  }, [navigation, isDirty, submitting, isAuthenticated]);

  const handleDismissGuestPrompt = useCallback(() => {
    if (!isAuthenticated) {
      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace('/(tabs)/home');
      }
    }
  }, [isAuthenticated]);

  const handleBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/home');
    }
  }, []);

  const handleGoToAuth = useCallback(() => {
    router.push('/auth');
  }, []);

  const handleOpenManualImport = useCallback(() => {
    setImportInitialMode('image');
    setImportInitialUrl('');
    setImportInitialImages(undefined);
    setImportModalOpen(true);
  }, []);

  const handleConfirmDiscardImport = useCallback(async () => {
    const jobIdToDelete = activeImportJobIdRef.current;
    if (!user?.uid || !jobIdToDelete || discardingImport) return;
    setDiscardingImport(true);
    try {
      await ImportJobsService.deleteJob(user.uid, jobIdToDelete);
      activeImportJobIdRef.current = null;
      setActiveImportJobId(null);
      setDiscardImportOpen(false);
      setIsImported(false);
      formRef.current?.markClean();
      allowLeaveRef.current = true;
      showToast('המתכון המיובא הוסר', 'info');
      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace('/(tabs)/my-recipes');
      }
      setTimeout(() => {
        allowLeaveRef.current = false;
      }, 300);
    } catch (err) {
      captureError(err, {
        service: 'propose-recipe',
        op: 'discardImportJob',
        importJobId: jobIdToDelete,
      });
      showToast('לא ניתן להסיר את הייבוא כרגע. נסו שוב.', 'error');
    } finally {
      setDiscardingImport(false);
    }
  }, [user?.uid, discardingImport, showToast]);

  const handleRecipeExtracted = useCallback(
    ({ data, sourceUrl }: { data: ExtractedRecipeData; sourceUrl: string | null }) => {
      const mapped = mapExtractedDataToForm(data);
      formRef.current?.populateFromExtracted(mapped, sourceUrl);
      setIsImported(true);
      showToast('המתכון יובא. עברו על הפרטים לפני השמירה.', 'success');
    },
    [showToast],
  );

  // Execute atomic create (shared by plain `user` direct submit and `approved`/`manager` Save Choice)
  const executeCreate = useCallback(
    async (
      collected: RecipeFormCollectedData,
      choice: { stage: 'tested' | 'to-try'; submit: boolean },
    ) => {
      if (!user?.uid) {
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
          ...contentFields
        } = collected;

        const authorName = profile?.fullName || user.displayName || user.email || undefined;

        // Both approved AND manager create visibility: 'private' from /propose-recipe
        const { recipeId, mediaUploadResults } = await createRecipeAtomic({
          recipeData: {
            ...contentFields,
            stage: choice.stage,
          },
          imagesToUpload: images,
          mediaItemsOrdered,
          uploadedBy: user.uid,
          authorName,
          submitForApproval: choice.submit,
          directPublish: false,
        });

        // Auto-consume background import job once recipe is saved
        const consumedJobId = activeImportJobIdRef.current;
        if (consumedJobId) {
          activeImportJobIdRef.current = null;
          setActiveImportJobId(null);
          void ImportJobsService.deleteJob(user.uid, consumedJobId).catch((err) => {
            captureError(err, {
              service: 'propose-recipe',
              op: 'consumeImportJob',
              importJobId: consumedJobId,
            });
          });
        }

        setSaveChoiceOpen(false);
        setPendingCreateData(null);
        setIsImported(false);
        formRef.current?.resetToEmpty();

        const baseSuccessMessage = choice.submit
          ? 'המתכון נשלח לאישור בהצלחה'
          : choice.stage === STAGE.TO_TRY
            ? 'המתכון נשמר ב־״לנסות״'
            : 'המתכון נשמר ב־״הספרייה שלי״';

        if (mediaUploadResults.failedCount > 0) {
          showToast(
            `${baseSuccessMessage} (${mediaUploadResults.failedCount} קבצי מדיה לא הועלו)`,
            'info',
            4500,
          );
        } else {
          showToast(baseSuccessMessage, 'success');
        }

        if (!choice.submit && recipeId) {
          allowLeaveRef.current = true;
          router.push(`/recipe/${recipeId}`);
          setTimeout(() => {
            allowLeaveRef.current = false;
          }, 300);
        }
      } catch (err) {
        captureError(err, {
          service: 'propose-recipe',
          op: 'createRecipeAtomic',
          submit: choice.submit,
        });
        showToast('לא הצלחנו לשמור את המתכון. אנא נסו שוב.', 'error', 4500);
      } finally {
        setSubmitting(false);
      }
    },
    [user, profile, showToast],
  );

  // Execute edit mode update (+ optional resubmit)
  const executeEditSave = useCallback(
    async (collected: RecipeFormCollectedData) => {
      if (!user?.uid || !editId) return;

      setSubmitting(true);
      try {
        const {
          images,
          imagesToDelete,
          mediaItemsOrdered,
          mediaToDelete,
          directPublish: _ignoredDirect,
          ...changes
        } = collected;

        const { mediaUploadResults } = await updateRecipeWithAssets(editId, {
          changes,
          images,
          imagesToDelete,
          mediaItemsOrdered,
          mediaToDelete,
          uploadedBy: user.uid,
        });

        if (isResubmit) {
          await RecipeSubmissionService.resubmit(editId);
        }

        formRef.current?.markClean();
        allowLeaveRef.current = true;

        const message = isResubmit
          ? 'המתכון עודכן ונשלח שוב לאישור בהצלחה'
          : 'המתכון עודכן בהצלחה!';
        if (mediaUploadResults.failedCount > 0) {
          showToast(
            `${message} (${mediaUploadResults.failedCount} קבצי מדיה לא הועלו)`,
            'info',
            4500,
          );
        } else {
          showToast(message, 'success');
        }

        if (router.canGoBack()) {
          router.back();
        } else {
          router.replace('/(tabs)/my-recipes');
        }
        setTimeout(() => {
          allowLeaveRef.current = false;
        }, 300);
      } catch (err) {
        captureError(err, {
          service: 'propose-recipe',
          op: isResubmit ? 'editAndResubmit' : 'editRecipe',
          recipeId: editId,
        });
        showToast('לא הצלחנו לעדכן את המתכון. אנא נסו שוב.', 'error', 4500);
      } finally {
        setSubmitting(false);
      }
    },
    [user, editId, isResubmit, showToast],
  );

  const handleFormSubmit = useCallback(
    async (collected: RecipeFormCollectedData) => {
      if (!isAuthenticated) {
        return;
      }

      if (isEditMode) {
        await executeEditSave(collected);
        return;
      }

      if (!isApproved) {
        // Plain `user`: direct atomic WriteBatch (recipes/{id} + recipe_submissions/{id})
        await executeCreate(collected, { stage: STAGE.TESTED, submit: true });
        return;
      }

      // `approved` & `manager`: open 2×2 Save Choice dialog
      setPendingCreateData(collected);
      setSaveChoiceOpen(true);
    },
    [isAuthenticated, isEditMode, isApproved, executeEditSave, executeCreate],
  );

  const handleSaveChoiceConfirm = useCallback(
    async (choice: SaveChoiceResult) => {
      if (!pendingCreateData) return;
      await executeCreate(pendingCreateData, choice);
    },
    [pendingCreateData, executeCreate],
  );

  // Role- and mode-adapted copy
  const allowDraft =
    isApproved && !isResubmit && (!isEditMode || editingRecipe?.visibility !== 'published');
  const pendingCompleteness = pendingCreateData
    ? getRecipeCompleteness({
        ...pendingCreateData,
        prepTime: pendingCreateData.prepTime > 0 ? pendingCreateData.prepTime : null,
        servings: pendingCreateData.servings > 0 ? pendingCreateData.servings : null,
      })
    : null;

  useEffect(() => {
    if (!shouldHighlightMissing || !isEditMode || loadingEditRecipe || !editingRecipe) return;
    const timer = setTimeout(() => {
      formRef.current?.highlightMissingForPublish();
    }, 120);
    return () => clearTimeout(timer);
  }, [shouldHighlightMissing, isEditMode, loadingEditRecipe, editingRecipe]);

  const headerTitle = isPreview
    ? 'תצוגה מקדימה'
    : isEditMode
      ? isResubmit
        ? 'עריכה ושליחה מחדש'
        : 'עריכת מתכון'
      : isApproved
        ? 'מתכון חדש'
        : 'הצעת מתכון';

  const submitLabel = isEditMode
    ? isResubmit
      ? 'שמור ושלח שוב לאישור'
      : 'שמור שינויים'
    : isApproved
      ? 'שמירה'
      : 'שלח מתכון';

  return (
    <View testID="propose-screen" collapsable={false} style={styles.screen}>
      <StackHeader title={headerTitle} onBack={handleBack} />

      <KeyboardAvoidingView
        behavior="padding"
        enabled={Platform.OS === 'ios' || keyboardVisible}
        style={styles.body}
      >
        {sessionLoading ? (
          <View style={styles.centerState}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        ) : !isAuthenticated ? (
          <View style={styles.guestGateWrap}>
            <View
              testID="propose-login-prompt"
              collapsable={false}
              style={[styles.guestGateCard, shadows.level1]}
            >
              <View style={styles.guestGateIconWrap}>
                <Ionicons name="log-in-outline" size={32} color={colors.primaryDark} />
              </View>
              <Text style={styles.guestGateTitle}>נדרשת התחברות</Text>
              <Text style={styles.guestGateBody}>
                רק משתמשים מחוברים יכולים להציע מתכונים. אנא התחבר או הירשם כדי להמשיך.
              </Text>
              <View style={styles.guestGateActions}>
                <Button
                  testID="propose-login-btn"
                  label="התחברות / הרשמה"
                  variant="primary"
                  fullWidth
                  onPress={handleGoToAuth}
                />
                <Button
                  testID="propose-login-dismiss-btn"
                  label="חזרה לדף הבית"
                  variant="secondary"
                  fullWidth
                  onPress={handleDismissGuestPrompt}
                />
              </View>
            </View>
          </View>
        ) : isEditMode && loadingEditRecipe ? (
          <View style={styles.centerState}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.loadingText}>טוען את המתכון לעריכה...</Text>
          </View>
        ) : isEditMode && editLoadError ? (
          <EmptyState
            icon="alert-circle-outline"
            title="שגיאה בטעינת המתכון"
            subtitle={editLoadError}
            actionLabel="חזרה לספרייה"
            onAction={() => {
              if (router.canGoBack()) {
                router.back();
              } else {
                router.replace('/(tabs)/my-recipes');
              }
            }}
          />
        ) : (
          <View style={styles.formWrapper}>
            {!isEditMode && activeImportJobId ? (
              <View testID="propose-import-job-banner" style={styles.importJobBanner}>
                <View style={styles.importJobBannerTextWrap}>
                  <Ionicons name="sparkles" size={16} color={colors.primaryDark} />
                  <Text style={styles.importJobBannerText} numberOfLines={2}>
                    מתכון שיובא ברקע — עברו על הפרטים ושמרו
                  </Text>
                </View>
                <Button
                  testID="propose-discard-import-btn"
                  label="מחק ייבוא"
                  variant="ghost"
                  size="sm"
                  disabled={submitting || discardingImport}
                  onPress={() => setDiscardImportOpen(true)}
                />
              </View>
            ) : null}
            <RecipeForm
              ref={formRef}
              initialRecipe={isEditMode ? editingRecipe : null}
              excludeRecipeId={isEditMode ? editId : null}
              submitLabel={submitLabel}
              clearLabel={isEditMode ? 'איפוס' : 'נקה טופס'}
              showAiImport={!isEditMode && isApproved}
              showPreviewToggle
              allowDraft={allowDraft}
              submitting={submitting}
              isImported={!isEditMode && isApproved && isImported && !activeImportJobId}
              onOpenAiImport={handleOpenManualImport}
              onSubmit={handleFormSubmit}
              onClear={() => setIsImported(false)}
              onDirtyChange={setIsDirty}
              onPreviewChange={setIsPreview}
            />
            {loadingImportJob ? (
              <View testID="propose-import-loading-overlay" style={styles.importLoadingOverlay}>
                <ActivityIndicator size="large" color={colors.primary} />
                <Text style={styles.loadingText}>טוען את המתכון המיובא...</Text>
              </View>
            ) : null}
          </View>
        )}
      </KeyboardAvoidingView>

      {/* 2×2 Save Choice Modal (approved & manager) */}
      <SaveChoiceModal
        visible={saveChoiceOpen}
        defaultStage={isImported ? STAGE.TO_TRY : STAGE.TESTED}
        submitting={submitting}
        completeness={pendingCompleteness}
        onConfirm={handleSaveChoiceConfirm}
        onReturnToComplete={() => {
          if (!submitting) {
            setSaveChoiceOpen(false);
            setPendingCreateData(null);
            setTimeout(() => formRef.current?.highlightMissingForPublish(), 80);
          }
        }}
        onCancel={() => {
          if (!submitting) {
            setSaveChoiceOpen(false);
            setPendingCreateData(null);
          }
        }}
      />

      {/* AI Recipe Import Modal (image / URL / YouTube + filler mini-game) */}
      <RecipeImportModal
        visible={importModalOpen}
        initialMode={importInitialMode}
        initialUrl={importInitialUrl}
        initialImageUris={importInitialImages}
        onClose={() => setImportModalOpen(false)}
        onExtracted={handleRecipeExtracted}
      />

      {/* Discard Background Import Job Confirmation */}
      <ConfirmDialog
        visible={discardImportOpen}
        testID="propose-discard-import-dialog"
        title="מחיקת מתכון מיובא"
        message="למחוק את המתכון שיובא ולחזור לספרייה?"
        confirmLabel="מחק ייבוא"
        cancelLabel="ביטול"
        destructive
        loading={discardingImport}
        onConfirm={() => {
          void handleConfirmDiscardImport();
        }}
        onCancel={() => {
          if (!discardingImport) setDiscardImportOpen(false);
        }}
      />

      {/* Unsaved Changes Leave Confirmation */}
      <ConfirmDialog
        visible={leaveConfirmOpen}
        title="שינויים לא נשמרו"
        message="יש לך שינויים שלא נשמרו שיאבדו. האם אתה בטוח שברצונך לעזוב את הדף?"
        confirmLabel="המשך בכל זאת"
        cancelLabel="ביטול"
        destructive
        onConfirm={() => {
          setLeaveConfirmOpen(false);
          allowLeaveRef.current = true;
          const action = pendingNavActionRef.current;
          pendingNavActionRef.current = null;
          if (action) {
            navigation.dispatch(action);
          }
          setTimeout(() => {
            allowLeaveRef.current = false;
          }, 300);
        }}
        onCancel={() => {
          setLeaveConfirmOpen(false);
          pendingNavActionRef.current = null;
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.surface0,
  },
  body: {
    flex: 1,
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
  },
  loadingText: {
    fontSize: typeScale.step0,
    ...fontStyles.bodyMedium,
    color: colors.ink3,
  },
  importLoadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.surface0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
  },
  guestGateWrap: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.xl,
  },
  guestGateCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: colors.surface1,
    borderRadius: radii.lg,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.hairline,
    alignItems: 'center',
    gap: spacing.md,
  },
  guestGateIconWrap: {
    width: 60,
    height: 60,
    borderRadius: radii.pill,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guestGateTitle: {
    fontSize: typeScale.step2,
    ...fontStyles.heading,
    color: colors.ink,
    textAlign: 'center',
  },
  guestGateBody: {
    fontSize: typeScale.step0,
    ...fontStyles.body,
    color: colors.ink2,
    lineHeight: 22,
    textAlign: 'center',
  },
  guestGateActions: {
    width: '100%',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  formWrapper: {
    flex: 1,
  },
  importJobBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    backgroundColor: colors.surface2,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  importJobBannerTextWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minWidth: 0,
  },
  importJobBannerText: {
    flex: 1,
    fontSize: typeScale.stepMinus1,
    ...fontStyles.bodyMedium,
    color: colors.ink,
    textAlign: 'left',
  },
});
