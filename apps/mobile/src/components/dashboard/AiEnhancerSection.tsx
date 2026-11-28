import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image as RNImage,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as FileSystem from 'expo-file-system';
import { Image } from 'expo-image';
import * as ImageManipulator from 'expo-image-manipulator';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontStyles, radii, spacing, statusColors, typeScale } from '@/theme';
import {
  Badge,
  Button,
  Card,
  Chip,
  HorizontalFadeScroll,
  ModalSheet,
  PressableScale,
  useToast,
} from '@/components/ui';
import { FullscreenMediaModal, type FullscreenMediaItem } from '@/components/recipe-detail';
import { GameHostModal } from '@/games-host';
import {
  AiEnhancementService,
  ENHANCEMENT_AXES,
  ENHANCEMENT_JPEG_QUALITY,
  ENHANCEMENT_PARAMETERS,
  MAX_ENHANCEMENT_INPUT_DIM,
  MAX_ENHANCEMENT_INSTRUCTION_LENGTH,
  type EnhancementAxis,
} from '@/services/recipes/ai-enhancement-service';
import { RecipeImageService } from '@/services/recipes/recipe-image-service';
import type { RecipeDoc, RecipeImageEntry } from '@/services/recipes/recipe-service';

const INITIAL_LIST_LIMIT = 10;

export interface AiEnhancerSectionProps {
  recipes: RecipeDoc[];
  loading: boolean;
  managerUid: string;
  onImageSaved: (recipeId: string) => void | Promise<void>;
}

interface EnhancedImageResult {
  base64: string;
  mimeType: string;
  dataUrl: string;
}

type AxisSelectionMap = Record<EnhancementAxis, string>;

const EMPTY_AXIS_SELECTION: AxisSelectionMap = {
  lighting: '',
  angle: '',
  surface: '',
  styling: '',
};

function getImageDimensions(uri: string): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), 4000);
    RNImage.getSize(
      uri,
      (width, height) => {
        clearTimeout(timer);
        resolve({ width, height });
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      },
    );
  });
}

async function prepareSourceImagePayload(
  sourceUrl: string,
): Promise<{ base64: string; mimeType: string }> {
  let localUri = sourceUrl;
  let tempFileToClean: string | null = null;

  if (sourceUrl.startsWith('http://') || sourceUrl.startsWith('https://')) {
    const cacheDir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
    if (!cacheDir) {
      throw new Error('אין גישה לתיקיית קבצים זמניים במכשיר');
    }
    const tempPath = `${cacheDir}enhance_src_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.jpg`;
    const download = await FileSystem.downloadAsync(sourceUrl, tempPath);
    if (download.status < 200 || download.status >= 300) {
      throw new Error(`הורדת התמונה המקורית נכשלה (${download.status})`);
    }
    localUri = download.uri;
    tempFileToClean = download.uri;
  }

  try {
    const dims = await getImageDimensions(localUri);
    const actions: ImageManipulator.Action[] = [];
    if (
      dims &&
      (dims.width > MAX_ENHANCEMENT_INPUT_DIM || dims.height > MAX_ENHANCEMENT_INPUT_DIM)
    ) {
      if (dims.width >= dims.height) {
        actions.push({ resize: { width: MAX_ENHANCEMENT_INPUT_DIM } });
      } else {
        actions.push({ resize: { height: MAX_ENHANCEMENT_INPUT_DIM } });
      }
    } else if (!dims) {
      actions.push({ resize: { width: MAX_ENHANCEMENT_INPUT_DIM } });
    }

    const manipulated = await ImageManipulator.manipulateAsync(localUri, actions, {
      compress: ENHANCEMENT_JPEG_QUALITY,
      format: ImageManipulator.SaveFormat.JPEG,
      base64: true,
    });

    if (!manipulated.base64) {
      throw new Error('קידוד התמונה לשליחה נכשל');
    }

    return {
      base64: manipulated.base64,
      mimeType: 'image/jpeg',
    };
  } finally {
    if (tempFileToClean) {
      await FileSystem.deleteAsync(tempFileToClean, { idempotent: true }).catch(() => {});
    }
  }
}

export function AiEnhancerSection({
  recipes,
  loading,
  managerUid,
  onImageSaved,
}: AiEnhancerSectionProps) {
  const { showToast } = useToast();

  // Accordion & picker list state
  const [expanded, setExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showAllRecipes, setShowAllRecipes] = useState(false);
  const [rowThumbs, setRowThumbs] = useState<Record<string, string | null>>({});

  // Dedicated Studio Bottom Sheet state
  const [studioRecipeId, setStudioRecipeId] = useState<string | null>(null);
  const [stripUrls, setStripUrls] = useState<Record<string, string | null>>({});
  const [activeImage, setActiveImage] = useState<RecipeImageEntry | null>(null);
  const [beforeUrl, setBeforeUrl] = useState<string | null>(null);
  const [loadingBefore, setLoadingBefore] = useState(false);
  const [axisValues, setAxisValues] = useState<AxisSelectionMap>(EMPTY_AXIS_SELECTION);
  const [styleOptionsOpen, setStyleOptionsOpen] = useState(false);
  const [instruction, setInstruction] = useState('');
  const [enhancedResult, setEnhancedResult] = useState<EnhancedImageResult | null>(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Sibling overlays
  const [fillerVisible, setFillerVisible] = useState(false);
  const [fillerReady, setFillerReady] = useState(false);
  const [fullscreenVisible, setFullscreenVisible] = useState(false);
  const [fullscreenIndex, setFullscreenIndex] = useState(0);

  const enhanceSeqRef = useRef(0);
  const fillerDelayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const eligibleRecipes = useMemo(() => {
    return recipes
      .filter((r) => Array.isArray(r.images) && r.images.length > 0)
      .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'he'));
  }, [recipes]);

  const filteredRecipes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return eligibleRecipes;
    return eligibleRecipes.filter((r) => (r.name || '').toLowerCase().includes(q));
  }, [eligibleRecipes, searchQuery]);

  const visibleRecipes = useMemo(() => {
    if (showAllRecipes || searchQuery.trim()) return filteredRecipes;
    return filteredRecipes.slice(0, INITIAL_LIST_LIMIT);
  }, [filteredRecipes, showAllRecipes, searchQuery]);

  const studioRecipe = useMemo(() => {
    if (!studioRecipeId) return null;
    return eligibleRecipes.find((r) => r.id === studioRecipeId) || null;
  }, [eligibleRecipes, studioRecipeId]);

  // Lazily load primary thumbnails for visible picker rows only when accordion is open
  useEffect(() => {
    if (!expanded || visibleRecipes.length === 0) return;
    const missing = visibleRecipes.filter((r) => !(r.id in rowThumbs));
    if (missing.length === 0) return;

    let cancelled = false;
    Promise.all(
      missing.map(async (recipe) => {
        const primary = recipe.images?.find((i) => i.isPrimary) || recipe.images?.[0];
        const url = primary
          ? await RecipeImageService.getOptimizedUrl(primary, '400x400').catch(() => null)
          : null;
        return [recipe.id, url] as const;
      }),
    ).then((entries) => {
      if (cancelled) return;
      setRowThumbs((prev) => {
        const next = { ...prev };
        for (const [id, url] of entries) {
          next[id] = url;
        }
        return next;
      });
    });

    return () => {
      cancelled = true;
    };
  }, [expanded, visibleRecipes, rowThumbs]);

  const selectImageForEnhance = useCallback((image: RecipeImageEntry) => {
    enhanceSeqRef.current += 1;
    if (fillerDelayTimerRef.current) {
      clearTimeout(fillerDelayTimerRef.current);
      fillerDelayTimerRef.current = null;
    }
    setActiveImage(image);
    setEnhancedResult(null);
    setAxisValues({ ...EMPTY_AXIS_SELECTION });
    setStyleOptionsOpen(false);
    setInstruction('');
    setStatusMessage('');
    setIsEnhancing(false);
    setIsSaving(false);
    setFillerVisible(false);
    setFillerReady(false);
    setFullscreenVisible(false);
    setBeforeUrl(null);
    setLoadingBefore(true);

    RecipeImageService.getOptimizedUrl(image, '1080x1080')
      .then((url) => {
        setBeforeUrl(url);
      })
      .catch(() => {
        setBeforeUrl(null);
      })
      .finally(() => {
        setLoadingBefore(false);
      });
  }, []);

  const openStudioForRecipe = useCallback(
    (recipe: RecipeDoc) => {
      const primary = recipe.images?.find((i) => i.isPrimary) || recipe.images?.[0];
      if (!primary) return;
      setStudioRecipeId(recipe.id);
      selectImageForEnhance(primary);
    },
    [selectImageForEnhance],
  );

  const handleCloseStudio = useCallback(() => {
    if (isSaving) return;
    enhanceSeqRef.current += 1;
    if (fillerDelayTimerRef.current) {
      clearTimeout(fillerDelayTimerRef.current);
      fillerDelayTimerRef.current = null;
    }
    setStudioRecipeId(null);
    setActiveImage(null);
    setBeforeUrl(null);
    setEnhancedResult(null);
    setStatusMessage('');
    setIsEnhancing(false);
    setFillerVisible(false);
    setFillerReady(false);
    setFullscreenVisible(false);
  }, [isSaving]);

  // Load multi-photo strip thumbnails inside the studio sheet
  useEffect(() => {
    if (!studioRecipe?.images?.length) {
      setStripUrls({});
      return;
    }

    let cancelled = false;
    Promise.all(
      studioRecipe.images.map(async (img, idx) => {
        const key = img.id || String(idx);
        const url = await RecipeImageService.getOptimizedUrl(img, '400x400').catch(() => null);
        return [key, url] as const;
      }),
    ).then((entries) => {
      if (cancelled) return;
      const map: Record<string, string | null> = {};
      for (const [k, url] of entries) {
        map[k] = url;
      }
      setStripUrls(map);
    });

    return () => {
      cancelled = true;
    };
  }, [studioRecipe]);

  useEffect(() => {
    return () => {
      if (fillerDelayTimerRef.current) {
        clearTimeout(fillerDelayTimerRef.current);
      }
    };
  }, []);

  const handleRunEnhance = useCallback(async () => {
    if (!activeImage || isEnhancing || isSaving) return;

    const seq = ++enhanceSeqRef.current;
    setIsEnhancing(true);
    setEnhancedResult(null);
    setStatusMessage('שולח לשיפור בעזרת AI...');
    setFillerReady(false);
    if (fillerDelayTimerRef.current) clearTimeout(fillerDelayTimerRef.current);
    // Launch filler mini-game only for longer live Gemini calls (> 5s)
    fillerDelayTimerRef.current = setTimeout(() => {
      if (seq === enhanceSeqRef.current) {
        setFillerVisible(true);
      }
    }, 5000);

    try {
      const originalUrl = await AiEnhancementService.getOriginalImageDownloadUrl(activeImage);
      const { base64, mimeType } = await prepareSourceImagePayload(originalUrl);
      if (seq !== enhanceSeqRef.current) return;

      const paramsPayload: Partial<Record<EnhancementAxis, string>> = {};
      for (const axis of ENHANCEMENT_AXES) {
        if (axisValues[axis]) {
          paramsPayload[axis] = axisValues[axis];
        }
      }

      const trimmedInstruction = instruction.trim();

      const result = await AiEnhancementService.enhanceFoodImage({
        image: { base64, mimeType },
        parameters: Object.keys(paramsPayload).length > 0 ? paramsPayload : undefined,
        instruction: trimmedInstruction || undefined,
      });

      if (seq !== enhanceSeqRef.current) return;
      if (fillerDelayTimerRef.current) {
        clearTimeout(fillerDelayTimerRef.current);
        fillerDelayTimerRef.current = null;
      }

      const outMime = result.mimeType || 'image/png';
      const dataUrl = `data:${outMime};base64,${result.base64}`;
      setEnhancedResult({ base64: result.base64, mimeType: outMime, dataUrl });

      // Write returned selectedParameters back into controls (user override wins)
      const selected = result.selectedParameters || {};
      setAxisValues((prev) => {
        const next: AxisSelectionMap = { ...EMPTY_AXIS_SELECTION };
        for (const axis of ENHANCEMENT_AXES) {
          const validValues = new Set(ENHANCEMENT_PARAMETERS[axis].options.map((o) => o.value));
          const candidate = prev[axis] || selected[axis] || '';
          next[axis] = candidate && validValues.has(candidate) ? candidate : '';
        }
        return next;
      });

      setStatusMessage('התמונה שופרה. הקישו על התמונות להשוואה במסך מלא.');
      setFillerReady(true);
    } catch (err) {
      if (seq !== enhanceSeqRef.current) return;
      if (fillerDelayTimerRef.current) {
        clearTimeout(fillerDelayTimerRef.current);
        fillerDelayTimerRef.current = null;
      }
      setFillerVisible(false);
      setFillerReady(false);
      setStatusMessage(AiEnhancementService.formatEnhancementError(err));
    } finally {
      if (seq === enhanceSeqRef.current) {
        setIsEnhancing(false);
      }
    }
  }, [activeImage, isEnhancing, isSaving, axisValues, instruction]);

  const handleApplyEnhanced = useCallback(async () => {
    if (!enhancedResult || !studioRecipe || !activeImage?.id || isSaving) return;

    setIsSaving(true);
    setStatusMessage('שומר את התמונה החדשה...');
    try {
      await AiEnhancementService.replaceRecipeImageWithBackup({
        recipeId: studioRecipe.id,
        imageId: activeImage.id,
        base64: enhancedResult.base64,
        mimeType: enhancedResult.mimeType,
        managerUid,
      });

      showToast('התמונה הוחלפה. התמונה המקורית נשמרה כגיבוי.', 'success');
      setRowThumbs((prev) => {
        const next = { ...prev };
        delete next[studioRecipe.id];
        return next;
      });
      setEnhancedResult(null);
      setStatusMessage('התמונה הוחלפה בהצלחה.');
      await onImageSaved(studioRecipe.id);
      handleCloseStudio();
    } catch (err) {
      setStatusMessage(AiEnhancementService.formatEnhancementError(err));
      showToast('שמירת התמונה המשופרת נכשלה. נסו שוב.', 'error');
    } finally {
      setIsSaving(false);
    }
  }, [
    enhancedResult,
    studioRecipe,
    activeImage,
    isSaving,
    managerUid,
    showToast,
    onImageSaved,
    handleCloseStudio,
  ]);

  const handleDiscardResult = useCallback(() => {
    if (isSaving) return;
    setEnhancedResult(null);
    setAxisValues({ ...EMPTY_AXIS_SELECTION });
    setInstruction('');
    setStatusMessage('');
  }, [isSaving]);

  const fullscreenItems = useMemo<FullscreenMediaItem[]>(() => {
    const items: FullscreenMediaItem[] = [];
    if (beforeUrl) {
      items.push({ id: 'before', type: 'image', uri: beforeUrl, caption: 'לפני' });
    }
    if (enhancedResult?.dataUrl) {
      items.push({ id: 'after', type: 'image', uri: enhancedResult.dataUrl, caption: 'אחרי' });
    }
    return items;
  }, [beforeUrl, enhancedResult]);

  const openFullscreen = useCallback(
    (pane: 'before' | 'after') => {
      if (fullscreenItems.length === 0) return;
      const idx =
        pane === 'after'
          ? Math.max(
              0,
              fullscreenItems.findIndex((i) => i.id === 'after'),
            )
          : 0;
      setFullscreenIndex(idx);
      setFullscreenVisible(true);
    },
    [fullscreenItems],
  );

  const selectedStyleCount = useMemo(
    () => ENHANCEMENT_AXES.filter((axis) => Boolean(axisValues[axis])).length,
    [axisValues],
  );

  const formLocked = isEnhancing || isSaving || Boolean(enhancedResult);
  const showComparison = isEnhancing || Boolean(enhancedResult);

  return (
    <View testID="dashboard-panel-enhancer" collapsable={false}>
      <Card style={styles.sectionCard}>
        {/* Accordion Header */}
        <View style={styles.sectionHeader}>
          <PressableScale
            testID="dashboard-section-enhancer"
            variant="button"
            onPress={() => setExpanded((prev) => !prev)}
            accessibilityRole="button"
            accessibilityState={{ expanded }}
            style={styles.sectionToggle}
          >
            <View style={styles.sectionTitleGroup}>
              <Ionicons name="sparkles-outline" size={20} color={colors.primaryDark} />
              <Text style={styles.sectionTitle}>שיפור תמונות (AI)</Text>
              <Badge label={String(eligibleRecipes.length)} tone="neutral" />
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
            {loading && eligibleRecipes.length === 0 ? (
              <View style={styles.loadingRow}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.emptyText}>טוען מתכונים עם תמונות...</Text>
              </View>
            ) : eligibleRecipes.length === 0 ? (
              <Text style={styles.emptyText}>אין מתכונים עם תמונות להצגה</Text>
            ) : (
              <>
                {/* Search Bar */}
                <View style={styles.searchWrap}>
                  <Ionicons name="search-outline" size={18} color={colors.ink3} />
                  <TextInput
                    testID="enhancer-search-input"
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                    placeholder="חיפוש מתכון לשיפור תמונה..."
                    placeholderTextColor={colors.ink4}
                    style={styles.searchInput}
                  />
                  {searchQuery.length > 0 ? (
                    <PressableScale
                      variant="icon"
                      onPress={() => setSearchQuery('')}
                      accessibilityLabel="נקה חיפוש"
                    >
                      <Ionicons name="close-circle" size={18} color={colors.ink3} />
                    </PressableScale>
                  ) : null}
                </View>

                {/* Clean Recipe Picker List with Thumbnails */}
                {visibleRecipes.length === 0 ? (
                  <Text style={styles.emptyText}>לא נמצאו מתכונים תואמים לחיפוש</Text>
                ) : (
                  <View style={styles.recipeList}>
                    {visibleRecipes.map((recipe) => {
                      const thumbUrl = rowThumbs[recipe.id];
                      const photoCount = recipe.images?.length || 0;
                      const hasAiEnhanced = Boolean(
                        recipe.images?.some((img) =>
                          Boolean((img as Record<string, any>).aiEnhanced),
                        ),
                      );

                      return (
                        <Pressable
                          key={recipe.id}
                          testID={`enhancer-recipe-${recipe.id}`}
                          onPress={() => openStudioForRecipe(recipe)}
                          accessibilityRole="button"
                          accessibilityLabel={`שיפור תמונת ${recipe.name}`}
                          style={({ pressed }) => [
                            styles.recipeRow,
                            pressed && styles.recipeRowPressed,
                          ]}
                        >
                          <View style={styles.rowThumbWrap}>
                            {thumbUrl ? (
                              <Image
                                source={{ uri: thumbUrl }}
                                style={styles.rowThumbImg}
                                contentFit="cover"
                                cachePolicy="memory-disk"
                                transition={120}
                              />
                            ) : (
                              <Ionicons name="image-outline" size={20} color={colors.ink4} />
                            )}
                          </View>

                          <View style={styles.rowInfo}>
                            <Text style={styles.rowTitle} numberOfLines={1}>
                              {recipe.name}
                            </Text>
                            <View style={styles.rowMetaBadges}>
                              <Text style={styles.rowMetaText}>
                                {photoCount === 1 ? 'תמונה אחת' : `${photoCount} תמונות`}
                              </Text>
                              {hasAiEnhanced ? <Badge label="שופר ב-AI" tone="success" /> : null}
                            </View>
                          </View>

                          <Ionicons name="chevron-back" size={18} color={colors.ink3} />
                        </Pressable>
                      );
                    })}

                    {!showAllRecipes && filteredRecipes.length > visibleRecipes.length ? (
                      <Button
                        label={`הצג את כל המתכונים (${filteredRecipes.length})`}
                        variant="secondary"
                        size="sm"
                        onPress={() => setShowAllRecipes(true)}
                      />
                    ) : null}
                  </View>
                )}
              </>
            )}
          </View>
        ) : null}
      </Card>

      {/* Dedicated AI Image Enhancer Studio Bottom Sheet */}
      <ModalSheet
        visible={Boolean(studioRecipe)}
        testID="enhancer-modal"
        title={studioRecipe?.name || 'שיפור תמונה (AI)'}
        subtitle="שיפור תמונה בעזרת AI · התמונה המקורית נשמרת כגיבוי"
        headerTone="surface2"
        footerTone="surface1"
        size="full"
        expandable
        initialHeightRatio={0.9}
        scrollable
        swipeToDismiss={!isSaving}
        onClose={handleCloseStudio}
        footer={
          <View style={styles.studioFooter}>
            {statusMessage ? <Text style={styles.statusText}>{statusMessage}</Text> : null}
            {!enhancedResult ? (
              <Button
                testID="enhancer-run-btn"
                label={isEnhancing ? 'משפר תמונה...' : 'שפר תמונה'}
                variant="primary"
                loading={isEnhancing}
                disabled={isEnhancing || isSaving || !activeImage}
                onPress={() => {
                  void handleRunEnhance();
                }}
                fullWidth
                icon={
                  !isEnhancing ? (
                    <Ionicons name="sparkles" size={17} color={colors.buttonColor} />
                  ) : undefined
                }
              />
            ) : (
              <View style={styles.resultActionsRow}>
                <Button
                  testID="enhancer-discard-btn"
                  label="בטל תוצאה"
                  variant="secondary"
                  disabled={isSaving}
                  onPress={handleDiscardResult}
                  style={styles.toolbarBtn}
                />
                <Button
                  testID="enhancer-apply-btn"
                  label="שמור והחלף"
                  variant="primary"
                  loading={isSaving}
                  disabled={isSaving}
                  onPress={() => {
                    void handleApplyEnhanced();
                  }}
                  style={styles.toolbarBtn}
                />
              </View>
            )}
          </View>
        }
      >
        <View style={styles.studioBody}>
          {/* Photo Selector Strip when selected recipe has multiple images */}
          {studioRecipe && studioRecipe.images && studioRecipe.images.length > 1 ? (
            <View style={styles.stripWrap}>
              <Text style={styles.sectionSubLabel}>בחרו תמונה לשיפור</Text>
              <HorizontalFadeScroll contentContainerStyle={styles.stripRow}>
                {studioRecipe.images.map((img, idx) => {
                  const key = img.id || String(idx);
                  const thumbUrl = stripUrls[key];
                  const aiEnhanced = Boolean((img as Record<string, any>).aiEnhanced);
                  const isTileSelected =
                    activeImage?.id === img.id || (!activeImage?.id && activeImage === img);

                  return (
                    <PressableScale
                      key={key}
                      testID={`enhancer-image-${img.id || idx}`}
                      variant="card"
                      disabled={isEnhancing || isSaving}
                      onPress={() => selectImageForEnhance(img)}
                      accessibilityLabel={`שפר תמונה ${idx + 1} של ${studioRecipe.name}`}
                      style={[styles.imageTile, isTileSelected && styles.imageTileSelected]}
                    >
                      {thumbUrl ? (
                        <Image
                          source={{ uri: thumbUrl }}
                          style={styles.tileImg}
                          contentFit="cover"
                          cachePolicy="memory-disk"
                          transition={120}
                        />
                      ) : (
                        <View style={styles.tilePlaceholder}>
                          <ActivityIndicator size="small" color={colors.primary} />
                        </View>
                      )}
                      <View style={styles.tileBadges}>
                        {img.isPrimary ? <Badge label="ראשית" tone="primary" /> : null}
                        {aiEnhanced ? <Badge label="AI" tone="success" /> : null}
                      </View>
                    </PressableScale>
                  );
                })}
              </HorizontalFadeScroll>
            </View>
          ) : null}

          {/* Generous Hero Preview (before AI) OR Side-by-Side Before/After (enhancing / ready) */}
          {!showComparison ? (
            <PressableScale
              testID="enhancer-preview-grid"
              variant="card"
              disabled={!beforeUrl}
              onPress={() => openFullscreen('before')}
              accessibilityRole="button"
              accessibilityLabel="הגדלת התמונה המקורית"
              style={styles.singlePreviewCard}
            >
              {loadingBefore ? (
                <View style={styles.paneCenter}>
                  <ActivityIndicator size="small" color={colors.primary} />
                </View>
              ) : beforeUrl ? (
                <Image
                  source={{ uri: beforeUrl }}
                  style={styles.paneImage}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                  transition={150}
                />
              ) : (
                <View style={styles.paneCenter}>
                  <Ionicons name="image-outline" size={28} color={colors.ink4} />
                </View>
              )}
              <View style={styles.paneLabelPill} pointerEvents="none">
                <Text style={styles.paneLabelText} maxFontSizeMultiplier={1.2}>
                  מקור · הקישו להגדלה
                </Text>
              </View>
            </PressableScale>
          ) : (
            <View testID="enhancer-before-after" collapsable={false} style={styles.compareGrid}>
              <PressableScale
                variant="card"
                disabled={!beforeUrl}
                onPress={() => openFullscreen('before')}
                accessibilityRole="button"
                accessibilityLabel="הגדלת תמונה לפני"
                style={styles.comparePane}
              >
                <View style={styles.paneLabelPill} pointerEvents="none">
                  <Text style={styles.paneLabelText} maxFontSizeMultiplier={1.2}>
                    לפני
                  </Text>
                </View>
                {beforeUrl ? (
                  <Image
                    source={{ uri: beforeUrl }}
                    style={styles.paneImage}
                    contentFit="cover"
                    cachePolicy="memory-disk"
                  />
                ) : (
                  <View style={styles.paneCenter}>
                    <Ionicons name="image-outline" size={24} color={colors.ink4} />
                  </View>
                )}
              </PressableScale>

              <PressableScale
                variant="card"
                disabled={!enhancedResult}
                onPress={() => openFullscreen('after')}
                accessibilityRole="button"
                accessibilityLabel="הגדלת תמונה אחרי"
                style={styles.comparePane}
              >
                <View style={styles.paneLabelPill} pointerEvents="none">
                  <Text style={styles.paneLabelText} maxFontSizeMultiplier={1.2}>
                    אחרי
                  </Text>
                </View>
                {isEnhancing ? (
                  <View style={styles.paneCenter}>
                    <ActivityIndicator size="small" color={colors.primary} />
                    <Text style={styles.paneHint}>משפר...</Text>
                  </View>
                ) : enhancedResult ? (
                  <RNImage
                    source={{ uri: enhancedResult.dataUrl }}
                    style={styles.paneImage}
                    resizeMode="cover"
                  />
                ) : null}
              </PressableScale>
            </View>
          )}

          {/* Free-text Instruction Input */}
          <View style={styles.instructionCard}>
            <View style={styles.instructionHeader}>
              <Text style={styles.sectionSubLabel}>הנחיה נוספת (אופציונלי)</Text>
              <Text style={styles.charCounter}>
                {instruction.length}/{MAX_ENHANCEMENT_INSTRUCTION_LENGTH}
              </Text>
            </View>
            <TextInput
              testID="enhancer-instruction-input"
              value={instruction}
              onChangeText={(text) =>
                setInstruction(text.slice(0, MAX_ENHANCEMENT_INSTRUCTION_LENGTH))
              }
              maxLength={MAX_ENHANCEMENT_INSTRUCTION_LENGTH}
              editable={!formLocked}
              placeholder="למשל: הוסף צמח תבלין טרי בצד, תאורה חמימה יותר..."
              placeholderTextColor={colors.ink4}
              returnKeyType="done"
              style={[styles.instructionInput, formLocked && styles.instructionInputDisabled]}
            />
          </View>

          {/* Collapsible Advanced Style Presets (auto-chosen by AI unless customized) */}
          <View style={styles.styleAccordionCard}>
            <Pressable
              onPress={() => setStyleOptionsOpen((prev) => !prev)}
              accessibilityRole="button"
              accessibilityState={{ expanded: styleOptionsOpen }}
              style={({ pressed }) => [
                styles.styleAccordionHeader,
                pressed && styles.styleAccordionHeaderPressed,
              ]}
            >
              <View style={styles.styleAccordionTitleGroup}>
                <Ionicons name="options-outline" size={18} color={colors.primaryDark} />
                <Text style={styles.styleAccordionTitle}>הגדרות סגנון מתקדמות</Text>
                <Badge
                  label={selectedStyleCount > 0 ? `${selectedStyleCount} נבחרו` : 'אוטומטי'}
                  tone={selectedStyleCount > 0 ? 'primary' : 'neutral'}
                />
              </View>
              <Ionicons
                name={styleOptionsOpen ? 'chevron-up' : 'chevron-down'}
                size={18}
                color={colors.ink3}
              />
            </Pressable>

            {styleOptionsOpen ? (
              <View style={styles.styleAccordionBody}>
                {ENHANCEMENT_AXES.map((axis) => {
                  const cfg = ENHANCEMENT_PARAMETERS[axis];
                  const selectedValue = axisValues[axis];
                  return (
                    <View key={axis} style={styles.axisBlock}>
                      <Text style={styles.axisLabel}>{cfg.label}</Text>
                      <HorizontalFadeScroll contentContainerStyle={styles.axisChips}>
                        <Chip
                          testID={`enhancer-param-${axis}-auto`}
                          label="אוטומטי"
                          selected={selectedValue === ''}
                          onPress={() => {
                            if (formLocked) return;
                            setAxisValues((prev) => ({ ...prev, [axis]: '' }));
                          }}
                        />
                        {cfg.options.map((opt) => (
                          <Chip
                            key={opt.value}
                            testID={`enhancer-param-${axis}-${opt.value}`}
                            label={opt.label}
                            selected={selectedValue === opt.value}
                            onPress={() => {
                              if (formLocked) return;
                              setAxisValues((prev) => ({ ...prev, [axis]: opt.value }));
                            }}
                          />
                        ))}
                      </HorizontalFadeScroll>
                    </View>
                  );
                })}
              </View>
            ) : null}
          </View>
        </View>
      </ModalSheet>

      {/* Sibling Filler Mini-Game during Gemini Enhancement */}
      <GameHostModal
        visible={fillerVisible}
        mode="filler"
        gameKey="random"
        asyncReady={fillerReady}
        readyBannerText="התמונה המשופרת מוכנה!"
        readyCtaLabel="צפה בתוצאה"
        loadingText="משפר את התמונה בעזרת AI... הנה משחק קטן בינתיים!"
        onViewResult={() => setFillerVisible(false)}
        onClose={() => setFillerVisible(false)}
      />

      {/* Sibling Fullscreen Before/After Viewer */}
      <FullscreenMediaModal
        visible={fullscreenVisible}
        items={fullscreenItems}
        initialIndex={fullscreenIndex}
        onClose={() => setFullscreenVisible(false)}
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
    gap: spacing.sm,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface0,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    paddingHorizontal: spacing.md,
    minHeight: 42,
  },
  searchInput: {
    flex: 1,
    ...fontStyles.body,
    fontSize: typeScale.stepMinus1,
    color: colors.ink,
    paddingVertical: 8,
    textAlign: 'right',
    writingDirection: 'rtl',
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
  recipeList: {
    gap: spacing.xs,
  },
  recipeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface0,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: spacing.sm,
  },
  recipeRowPressed: {
    backgroundColor: colors.surface2,
  },
  rowThumbWrap: {
    width: 48,
    height: 48,
    borderRadius: radii.sm,
    backgroundColor: colors.surface2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  rowThumbImg: {
    width: '100%',
    height: '100%',
  },
  rowInfo: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  rowTitle: {
    ...fontStyles.bodyBold,
    fontSize: typeScale.step0,
    color: colors.ink,
    textAlign: 'left',
  },
  rowMetaBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  rowMetaText: {
    ...fontStyles.body,
    fontSize: 12,
    color: colors.ink3,
    textAlign: 'left',
  },
  studioBody: {
    gap: spacing.md,
    paddingBottom: spacing.md,
  },
  sectionSubLabel: {
    ...fontStyles.bodyBold,
    fontSize: typeScale.stepMinus1,
    color: colors.ink2,
    textAlign: 'left',
  },
  stripWrap: {
    gap: spacing.xs,
  },
  stripRow: {
    gap: spacing.sm,
    paddingVertical: 2,
  },
  imageTile: {
    width: 76,
    height: 76,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: colors.hairlineStrong,
    backgroundColor: colors.surface2,
    overflow: 'hidden',
    position: 'relative',
  },
  imageTileSelected: {
    borderColor: colors.primary,
    borderWidth: 2.5,
  },
  tileImg: {
    width: '100%',
    height: '100%',
  },
  tilePlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileBadges: {
    position: 'absolute',
    top: 4,
    start: 4,
    flexDirection: 'row',
    gap: 4,
  },
  singlePreviewCard: {
    width: '100%',
    aspectRatio: 4 / 3,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surface2,
    overflow: 'hidden',
    position: 'relative',
  },
  compareGrid: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  comparePane: {
    flex: 1,
    aspectRatio: 1,
    backgroundColor: colors.surface2,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.hairline,
    overflow: 'hidden',
    position: 'relative',
  },
  paneLabelPill: {
    position: 'absolute',
    top: 8,
    start: 8,
    zIndex: 2,
    backgroundColor: statusColors.darkScrim,
    paddingVertical: 3,
    paddingHorizontal: 9,
    borderRadius: radii.pill,
  },
  paneLabelText: {
    ...fontStyles.bodyBold,
    fontSize: 11,
    color: colors.buttonColor,
    includeFontPadding: false,
  },
  paneImage: {
    width: '100%',
    height: '100%',
  },
  paneCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    padding: spacing.sm,
  },
  paneHint: {
    ...fontStyles.body,
    fontSize: 12,
    color: colors.ink3,
    textAlign: 'center',
  },
  instructionCard: {
    backgroundColor: colors.surface1,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: spacing.md,
    gap: spacing.xs,
  },
  instructionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  charCounter: {
    ...fontStyles.body,
    fontSize: 11,
    color: colors.ink3,
  },
  instructionInput: {
    backgroundColor: colors.surface0,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    minHeight: 44,
    ...fontStyles.body,
    fontSize: typeScale.stepMinus1,
    color: colors.ink,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  instructionInputDisabled: {
    opacity: 0.6,
    backgroundColor: colors.surface2,
  },
  styleAccordionCard: {
    backgroundColor: colors.surface1,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.hairline,
    overflow: 'hidden',
  },
  styleAccordionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    gap: spacing.sm,
  },
  styleAccordionHeaderPressed: {
    backgroundColor: colors.surface2,
  },
  styleAccordionTitleGroup: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minWidth: 0,
  },
  styleAccordionTitle: {
    ...fontStyles.bodyBold,
    fontSize: typeScale.stepMinus1,
    color: colors.ink,
    textAlign: 'left',
    flexShrink: 1,
  },
  styleAccordionBody: {
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
    padding: spacing.md,
    gap: spacing.md,
  },
  axisBlock: {
    gap: 6,
  },
  axisLabel: {
    ...fontStyles.bodyBold,
    fontSize: 12,
    color: colors.ink2,
    textAlign: 'left',
  },
  axisChips: {
    gap: spacing.xs,
    paddingVertical: 2,
  },
  studioFooter: {
    gap: spacing.xs,
  },
  statusText: {
    ...fontStyles.bodyMedium,
    fontSize: 12.5,
    color: colors.ink2,
    textAlign: 'left',
  },
  resultActionsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  toolbarBtn: {
    flex: 1,
  },
});
