import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Linking,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type NativeSyntheticEvent,
  type TextLayoutEventData,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import {
  formatCookingTime,
  getLocalizedCategoryName,
} from '@cookbook/core/recipe-utils/recipe-data-utils';
import { getRecipeImages } from '@cookbook/core/recipe-utils/recipe-image-utils';
import {
  formatIngredientAmount,
  scaleIngredients,
} from '@cookbook/core/recipe-utils/recipe-ingredients-utils';
import { colors, fontStyles, radii, shadows, spacing, statusColors, typeScale } from '@/theme';
import { Badge, Card, HorizontalFadeScroll, PressableScale } from '@/components/ui';
import {
  MediaInstructionService,
  type MediaInstructionItem,
} from '@/services/recipes/media-instruction-service';
import type { RecipeImageEntry } from '@/services/recipes/recipe-service';
import { CookModePanel, type CookModeIngredientPeekItem, type CookModeStep } from './CookModePanel';
import type { FullscreenMediaItem } from './FullscreenMediaModal';
import { ImageCarousel } from './ImageCarousel';

export interface RecipeContentRecipe {
  id: string;
  name: string;
  category?: string;
  description?: string;
  attribution?: string;
  difficulty?: string;
  prepTime?: number;
  waitTime?: number;
  servings?: number;
  servingsUnit?: string;
  ingredients?: any[];
  ingredientSections?: any[];
  instructions?: string[];
  stages?: Array<{ title?: string; instructions: string[] }>;
  mediaInstructions?: any[];
  comments?: string[];
  images?: RecipeImageEntry[];
}

export interface RecipeContentProps {
  recipe: RecipeContentRecipe;
  role?: string;
  servings: number;
  onChangeServings: (nextServings: number) => void;
  checkedIngredients: Record<number, boolean>;
  onToggleIngredient: (globalIndex: number) => void;
  activeStepIndex: number;
  onSelectStep: (stepIndex: number) => void;
  cookMode: boolean;
  onToggleCookMode: () => void;
  onOpenFullscreen: (index: number, items: FullscreenMediaItem[]) => void;
  headerStatusBadge?: React.ReactNode;
  titleEndAction?: React.ReactNode;
  /** Optional sibling pill rendered beside the compact Cook Mode toggle (e.g. Add to Meal). */
  mealAction?: React.ReactNode;
  /** Reports the bottom Y offset of the hero title so parent screens can fade a sticky header title in. */
  onTitleLayout?: (bottomY: number) => void;
  /** Hide the Cook Mode action bar & panel (used for WYSIWYG Preview inside RecipeForm). */
  hideCookMode?: boolean;
  /** True when the author is viewing their own incomplete private draft. */
  isOwnerDraft?: boolean;
  /** Opens edit mode from compact author add-section placeholder cards. */
  onEditRecipe?: () => void;
  servingsTestIDPrefix?: string;
  cookModeToggleTestID?: string;
}

interface NormalizedIngredient {
  amount?: number | string | null;
  unit?: string;
  item: string;
}

interface IndexedIngredientRow {
  globalIndex: number;
  amount: string;
  unit: string;
  item: string;
}

interface IndexedIngredientSection {
  sectionIndex: number;
  title?: string;
  items: IndexedIngredientRow[];
}

interface IndexedInstructionStage {
  stageIndex: number;
  title?: string;
  steps: Array<{ stepIndex: number; localNumber: number; text: string }>;
}

interface ResolvedStepMediaItem {
  id: string;
  type: 'image' | 'video';
  uri: string;
  caption: string;
  order: number;
}

const filterRoleImages = getRecipeImages as unknown as (
  recipe: any,
  userRole?: string,
) => RecipeImageEntry[];

const URL_SPLIT_RE = /(https?:\/\/[^\s]+)/g;
const URL_TEST_RE = /^https?:\/\/[^\s]+$/i;

/**
 * Formats an ingredient amount via `@cookbook/core` `formatIngredientAmount` verbatim
 * and wraps multi-token mixed fractions (e.g. "1 1/2") in Unicode LRI/PDI so RTL Hebrew
 * text never bidi-reorders them. Returns empty string for null/empty amounts.
 */
function formatBidiAmount(rawAmount: number | string | null | undefined): string {
  const formatted = formatIngredientAmount(rawAmount);
  if (!formatted) return '';
  return formatted.includes(' ') ? `\u2066${formatted}\u2069` : formatted;
}

function renderAttributionSegments(attribution: string) {
  const parts = attribution.split(URL_SPLIT_RE);
  return parts.map((part, idx) => {
    if (!part) return null;
    if (URL_TEST_RE.test(part)) {
      return (
        <Text
          key={`attr-url-${idx}`}
          style={styles.attributionLink}
          onPress={() => {
            void Linking.openURL(part).catch(() => {});
          }}
        >
          {part}
        </Text>
      );
    }
    return <Text key={`attr-txt-${idx}`}>{part}</Text>;
  });
}

export function RecipeContent({
  recipe,
  role = 'public',
  servings,
  onChangeServings,
  checkedIngredients,
  onToggleIngredient,
  activeStepIndex,
  onSelectStep,
  cookMode,
  onToggleCookMode,
  onOpenFullscreen,
  headerStatusBadge,
  titleEndAction,
  mealAction,
  onTitleLayout,
  hideCookMode = false,
  isOwnerDraft = false,
  onEditRecipe,
  servingsTestIDPrefix = '',
  cookModeToggleTestID = 'cook-mode-toggle',
}: RecipeContentProps) {
  const [servingsInput, setServingsInput] = useState(String(servings));
  const [descExpanded, setDescExpanded] = useState(false);
  const [descTruncated, setDescTruncated] = useState(false);
  const [attributionExpanded, setAttributionExpanded] = useState(false);
  const [stepMedia, setStepMedia] = useState<ResolvedStepMediaItem[]>([]);

  const servingsFocusedRef = useRef(false);
  const mediaSeqRef = useRef(0);

  useEffect(() => {
    setDescExpanded(false);
    setDescTruncated(false);
    setAttributionExpanded(false);
    servingsFocusedRef.current = false;
  }, [recipe.id]);

  useEffect(() => {
    if (!servingsFocusedRef.current) {
      setServingsInput(String(servings));
    }
  }, [servings, recipe.id]);

  // Resolve step media URLs asynchronously whenever the recipe or its media changes
  useEffect(() => {
    const seq = ++mediaSeqRef.current;
    const rawMedia: MediaInstructionItem[] = Array.isArray(recipe.mediaInstructions)
      ? [...recipe.mediaInstructions].sort((a, b) => (a?.order ?? 0) - (b?.order ?? 0))
      : [];

    if (rawMedia.length === 0) {
      setStepMedia([]);
      return;
    }

    setStepMedia([]);
    void Promise.all(
      rawMedia.map(async (item, idx): Promise<ResolvedStepMediaItem | null> => {
        const resolved = await MediaInstructionService.resolveMediaUrl(item);
        if (!resolved) return null;
        return {
          id: item.id || `media-${idx}`,
          type: item.type === 'video' ? 'video' : 'image',
          uri: resolved,
          caption: typeof item.caption === 'string' ? item.caption.trim() : '',
          order: typeof item.order === 'number' ? item.order : idx,
        };
      }),
    ).then((items) => {
      if (seq !== mediaSeqRef.current) return;
      setStepMedia(items.filter((entry): entry is ResolvedStepMediaItem => entry !== null));
    });
  }, [recipe.id, recipe.mediaInstructions]);

  const accessibleImages = useMemo<RecipeImageEntry[]>(() => {
    if (!Array.isArray(recipe.images) || recipe.images.length === 0) return [];
    const effectiveRole = role === 'guest' || role === 'user' ? 'public' : role;
    const withDefaultAccess = {
      ...recipe,
      images: recipe.images.map((img) =>
        img && typeof img === 'object' && !img.access ? { ...img, access: 'public' } : img,
      ),
    };
    return filterRoleImages(withDefaultAccess, effectiveRole);
  }, [recipe, role]);

  const baseServings = recipe.servings && recipe.servings > 0 ? recipe.servings : 1;

  // Scaled & globally 0-based indexed ingredients using @cookbook/core `scaleIngredients`.
  // Separated from `checkedIngredients` so checking an item never re-runs scaling math.
  const { ingredientSections, hasAnyQuantity } = useMemo(() => {
    let cursor = 0;
    let anyQty = false;

    if (Array.isArray(recipe.ingredientSections) && recipe.ingredientSections.length > 0) {
      const scaled = scaleIngredients(recipe.ingredientSections, baseServings, servings) as Array<{
        title?: string;
        items?: NormalizedIngredient[];
      }>;

      const sections: IndexedIngredientSection[] = scaled.map((sec, sIdx) => {
        const items: IndexedIngredientRow[] = (sec.items || []).map((ing) => {
          const idx = cursor++;
          const amount = formatBidiAmount(ing.amount);
          const unit = (ing.unit ?? '').toString().trim();
          const item = (ing.item ?? '').toString().trim();
          if (amount || unit) anyQty = true;
          return { globalIndex: idx, amount, unit, item };
        });
        return { sectionIndex: sIdx, title: sec.title, items };
      });

      return { ingredientSections: sections, hasAnyQuantity: anyQty };
    }

    const scaledFlat = scaleIngredients(
      recipe.ingredients || [],
      baseServings,
      servings,
    ) as NormalizedIngredient[];

    const items: IndexedIngredientRow[] = (Array.isArray(scaledFlat) ? scaledFlat : []).map(
      (ing) => {
        const idx = cursor++;
        const amount = formatBidiAmount(ing.amount);
        const unit = (ing.unit ?? '').toString().trim();
        const item = (ing.item ?? '').toString().trim();
        if (amount || unit) anyQty = true;
        return { globalIndex: idx, amount, unit, item };
      },
    );

    return {
      ingredientSections: items.length > 0 ? [{ sectionIndex: 0, title: undefined, items }] : [],
      hasAnyQuantity: anyQty,
    };
  }, [recipe, baseServings, servings]);

  const flatCookIngredients = useMemo<CookModeIngredientPeekItem[]>(() => {
    const peek: CookModeIngredientPeekItem[] = [];
    for (const sec of ingredientSections) {
      for (const ing of sec.items) {
        peek.push({
          index: ing.globalIndex,
          amount: ing.amount,
          unit: ing.unit,
          item: ing.item,
          sectionTitle: sec.title,
          checked: Boolean(checkedIngredients[ing.globalIndex]),
        });
      }
    }
    return peek;
  }, [ingredientSections, checkedIngredients]);

  // Normalized instruction stages & flat step list for Cook Mode (0-based global indices)
  const { instructionStages, cookSteps } = useMemo(() => {
    let cursor = 0;
    const flat: CookModeStep[] = [];

    if (Array.isArray(recipe.stages) && recipe.stages.length > 0) {
      const stages: IndexedInstructionStage[] = recipe.stages.map((st, stageIdx) => {
        const steps = (st.instructions || []).map((text, localIdx) => {
          const stepIndex = cursor++;
          flat.push({ stepIndex, text, stageTitle: st.title });
          return { stepIndex, localNumber: localIdx + 1, text };
        });
        return { stageIndex: stageIdx, title: st.title, steps };
      });
      return { instructionStages: stages, cookSteps: flat };
    }

    const steps = (recipe.instructions || []).map((text, localIdx) => {
      const stepIndex = cursor++;
      flat.push({ stepIndex, text });
      return { stepIndex, localNumber: localIdx + 1, text };
    });

    return {
      instructionStages: steps.length > 0 ? [{ stageIndex: 0, title: undefined, steps }] : [],
      cookSteps: flat,
    };
  }, [recipe]);

  const nonEmptyComments = useMemo(
    () => (recipe.comments || []).map((c) => (c ?? '').toString().trim()).filter(Boolean),
    [recipe.comments],
  );

  const applyServings = useCallback(
    (nextVal: number) => {
      const clamped = Math.max(1, Math.min(9999, Math.round(nextVal)));
      setServingsInput(String(clamped));
      onChangeServings(clamped);
    },
    [onChangeServings],
  );

  const handleServingsTextChange = useCallback(
    (text: string) => {
      const digitsOnly = text.replace(/[^0-9]/g, '');
      setServingsInput(digitsOnly);
      const parsed = parseInt(digitsOnly, 10);
      if (Number.isFinite(parsed) && parsed >= 1) {
        onChangeServings(Math.min(9999, parsed));
      }
    },
    [onChangeServings],
  );

  const handleServingsInputBlur = useCallback(() => {
    servingsFocusedRef.current = false;
    const parsed = parseInt(servingsInput, 10);
    if (!Number.isFinite(parsed) || parsed < 1) {
      setServingsInput(String(servings));
    } else {
      applyServings(parsed);
    }
  }, [servingsInput, servings, applyServings]);

  const handleToggleCookMode = useCallback(() => {
    if (!cookMode && activeStepIndex < 0 && cookSteps.length > 0) {
      onSelectStep(0);
    }
    onToggleCookMode();
  }, [cookMode, activeStepIndex, cookSteps.length, onSelectStep, onToggleCookMode]);

  const handleStepPress = useCallback(
    (stepIndex: number) => {
      if (cookMode) {
        onSelectStep(stepIndex);
        return;
      }
      onSelectStep(activeStepIndex === stepIndex ? -1 : stepIndex);
    },
    [cookMode, activeStepIndex, onSelectStep],
  );

  const handlePressStepMedia = useCallback(
    (index: number) => {
      const items: FullscreenMediaItem[] = stepMedia.map((m) => ({
        id: m.id,
        type: m.type,
        uri: m.uri,
        caption: m.caption,
      }));
      onOpenFullscreen(index, items);
    },
    [stepMedia, onOpenFullscreen],
  );

  const handleDescTextLayout = useCallback((event: NativeSyntheticEvent<TextLayoutEventData>) => {
    const lines = event.nativeEvent?.lines || [];
    if (lines.length > 2) {
      setDescTruncated(true);
    }
  }, []);

  const showDescriptionToggle =
    Boolean(recipe.description) &&
    (descTruncated ||
      descExpanded ||
      (recipe.description?.trim().length || 0) > 105 ||
      (recipe.description?.includes('\n') ?? false));

  return (
    <>
      {/* Editorial Recipe Header (Quiet Eyebrow + Display Title + Description) */}
      <View style={styles.headerBlock}>
        {recipe.category || headerStatusBadge ? (
          <View style={styles.eyebrowRow}>
            {recipe.category ? (
              <Text style={styles.categoryText} maxFontSizeMultiplier={1.2}>
                {getLocalizedCategoryName(recipe.category)}
              </Text>
            ) : null}

            {headerStatusBadge ?? null}
          </View>
        ) : null}

        {titleEndAction ? (
          <View
            style={styles.titleRow}
            onLayout={(e) => {
              onTitleLayout?.(e.nativeEvent.layout.y + e.nativeEvent.layout.height);
            }}
          >
            <Text
              testID="recipe-title"
              textBreakStrategy="balanced"
              style={[styles.title, styles.titleFlex]}
            >
              {recipe.name}
            </Text>
            <View style={styles.titleEndAction}>{titleEndAction}</View>
          </View>
        ) : (
          <Text
            testID="recipe-title"
            textBreakStrategy="balanced"
            style={styles.title}
            onLayout={(e) => {
              onTitleLayout?.(e.nativeEvent.layout.y + e.nativeEvent.layout.height);
            }}
          >
            {recipe.name}
          </Text>
        )}

        {recipe.description && recipe.description.trim() ? (
          <View style={styles.descWrap}>
            <Text
              testID="recipe-description"
              numberOfLines={descExpanded ? undefined : 2}
              onTextLayout={handleDescTextLayout}
              style={styles.description}
            >
              {recipe.description.trim()}
            </Text>
            {showDescriptionToggle ? (
              <Pressable
                testID="recipe-description-toggle"
                onPress={() => setDescExpanded((v) => !v)}
                hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
                style={styles.showMoreBtn}
              >
                <Text style={styles.showMoreText} maxFontSizeMultiplier={1.25}>
                  {descExpanded ? 'הצג פחות' : 'הצג עוד'}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>

      {/* Compact Action Bar + Non-Destructive Cook Mode Step Navigator (hide Cook Mode when no steps; keep My Meal enabled!) */}
      {!hideCookMode && cookSteps.length > 0 ? (
        <CookModePanel
          enabled={cookMode}
          onToggle={handleToggleCookMode}
          steps={cookSteps}
          activeStepIndex={activeStepIndex}
          onSelectStep={onSelectStep}
          ingredients={flatCookIngredients}
          onToggleIngredient={onToggleIngredient}
          secondaryAction={mealAction}
          toggleTestID={cookModeToggleTestID}
          recipeId={recipe.id}
          recipeName={recipe.name}
          stepTimers={
            (
              recipe as {
                stepTimers?: import('@cookbook/core/recipe-utils/step-timers').RecipeStepTimersPayload;
              }
            ).stepTimers
          }
        />
      ) : mealAction ? (
        <View style={styles.mealOnlyRow}>{mealAction}</View>
      ) : null}

      {/* Hero Photo Carousel */}
      {accessibleImages.length > 0 ? (
        <ImageCarousel
          recipeId={recipe.id}
          images={accessibleImages}
          onPressImage={onOpenFullscreen}
        />
      ) : null}

      {/* Editorial Metadata Strip (only populated cells when draft; full 3 cells when complete) */}
      {(() => {
        const hasPrep = typeof recipe.prepTime === 'number' && recipe.prepTime > 0;
        const hasWait = typeof recipe.waitTime === 'number' && recipe.waitTime > 0;
        const hasDiff = Boolean(recipe.difficulty && recipe.difficulty.trim());
        const hasAttr = Boolean(recipe.attribution && recipe.attribution.trim());
        const showAllThree = hasPrep && hasDiff;
        const cells: Array<{ key: string; label: string; value: string }> = showAllThree
          ? [
              { key: 'prep', label: 'זמן הכנה', value: formatCookingTime(recipe.prepTime || 0) },
              { key: 'wait', label: 'זמן המתנה', value: formatCookingTime(recipe.waitTime || 0) },
              { key: 'diff', label: 'רמת קושי', value: recipe.difficulty || '-' },
            ]
          : [
              ...(hasPrep
                ? [
                    {
                      key: 'prep',
                      label: 'זמן הכנה',
                      value: formatCookingTime(recipe.prepTime || 0),
                    },
                  ]
                : []),
              ...(hasWait
                ? [
                    {
                      key: 'wait',
                      label: 'זמן המתנה',
                      value: formatCookingTime(recipe.waitTime || 0),
                    },
                  ]
                : []),
              ...(hasDiff
                ? [{ key: 'diff', label: 'רמת קושי', value: recipe.difficulty || '' }]
                : []),
            ];

        if (cells.length === 0 && !hasAttr) return null;

        return (
          <View style={[styles.metaStrip, shadows.level1]}>
            {cells.length > 0 ? (
              <View style={styles.metaCellsRow}>
                {cells.map((cell, idx) => (
                  <View
                    key={cell.key}
                    style={[styles.metaCell, idx < cells.length - 1 && styles.metaCellBorderEnd]}
                  >
                    <Text style={styles.metaKey} maxFontSizeMultiplier={1.2}>
                      {cell.label}
                    </Text>
                    <Text style={styles.metaVal} numberOfLines={1} maxFontSizeMultiplier={1.2}>
                      {cell.value}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}

            {hasAttr ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={attributionExpanded ? 'כיווץ מקור המתכון' : 'הרחבת מקור המתכון'}
                onPress={() => setAttributionExpanded((v) => !v)}
                style={({ pressed }) => [
                  styles.attributionRow,
                  cells.length === 0 && styles.attributionRowNoBorder,
                  pressed && styles.attributionRowPressed,
                ]}
              >
                <Text style={styles.attributionLabel} maxFontSizeMultiplier={1.2}>
                  מקור:
                </Text>
                <Text
                  style={styles.attributionText}
                  numberOfLines={attributionExpanded ? undefined : 1}
                >
                  {renderAttributionSegments(recipe.attribution!.trim())}
                </Text>
              </Pressable>
            ) : null}
          </View>
        );
      })()}

      {/* Ingredients & Interactive Servings Stepper (or compact Author Add-Ingredients card) */}
      {ingredientSections.length > 0 ? (
        <Card style={styles.sectionCard}>
          <View style={styles.ingredientsHeader}>
            <View style={styles.ingredientsTitleCol}>
              <Text style={styles.sectionTitle}>מצרכים</Text>
              {recipe.servings && recipe.servings > 0 && servings !== baseServings ? (
                <Pressable
                  testID={`${servingsTestIDPrefix}servings-reset-btn`}
                  onPress={() => applyServings(baseServings)}
                  hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
                >
                  <Text style={styles.resetServingsLink} maxFontSizeMultiplier={1.25}>
                    {`איפוס למקור (${baseServings})`}
                  </Text>
                </Pressable>
              ) : null}
            </View>

            {recipe.servings && recipe.servings > 0 ? (
              <View style={styles.servingsGroup}>
                <Text style={styles.servingsUnitLabel} maxFontSizeMultiplier={1.2}>
                  {recipe.servingsUnit || 'מנות'}
                </Text>
                <View style={styles.stepperPill}>
                  <PressableScale
                    variant="icon"
                    testID={`${servingsTestIDPrefix}servings-dec-btn`}
                    disabled={servings <= 1}
                    onPress={() => applyServings(servings - 1)}
                    accessibilityRole="button"
                    accessibilityLabel="פחות מנות"
                    style={[styles.stepperBtn, servings <= 1 && styles.stepperBtnDisabled]}
                  >
                    <Ionicons
                      name="remove"
                      size={17}
                      color={servings <= 1 ? colors.ink4 : colors.ink}
                    />
                  </PressableScale>

                  <TextInput
                    testID={`${servingsTestIDPrefix}servings-value`}
                    value={servingsInput}
                    onFocus={() => {
                      servingsFocusedRef.current = true;
                    }}
                    onChangeText={handleServingsTextChange}
                    onBlur={handleServingsInputBlur}
                    onSubmitEditing={handleServingsInputBlur}
                    keyboardType="number-pad"
                    returnKeyType="done"
                    selectTextOnFocus
                    maxLength={4}
                    accessibilityLabel="מספר מנות"
                    style={styles.servingsInput}
                  />

                  <PressableScale
                    variant="icon"
                    testID={`${servingsTestIDPrefix}servings-inc-btn`}
                    onPress={() => applyServings(servings + 1)}
                    accessibilityRole="button"
                    accessibilityLabel="יותר מנות"
                    style={styles.stepperBtn}
                  >
                    <Ionicons name="add" size={17} color={colors.ink} />
                  </PressableScale>
                </View>
              </View>
            ) : null}
          </View>

          <View style={styles.ingredientsList}>
            {ingredientSections.map((section) => (
              <View key={`ing-sec-${section.sectionIndex}`} style={styles.ingredientSectionWrap}>
                {section.title ? (
                  <View
                    testID={`ingredient-section-${section.sectionIndex}`}
                    collapsable={false}
                    style={styles.ingredientSectionHeader}
                  >
                    <View style={styles.ingredientSectionDot} />
                    <Text style={styles.ingredientSectionTitle}>{section.title}</Text>
                  </View>
                ) : null}

                {section.items.map((ing, localIdx) => {
                  const isChecked = Boolean(checkedIngredients[ing.globalIndex]);
                  const isLastInSection = localIdx === section.items.length - 1;
                  return (
                    <Pressable
                      key={`ing-row-${ing.globalIndex}`}
                      testID={`ingredient-row-${ing.globalIndex}`}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: isChecked }}
                      onPress={() => onToggleIngredient(ing.globalIndex)}
                      style={[styles.ingredientRow, isLastInSection && styles.ingredientRowLast]}
                    >
                      <View style={[styles.checkboxBox, isChecked && styles.checkboxBoxChecked]}>
                        {isChecked ? (
                          <Ionicons name="checkmark" size={13} color={colors.buttonColor} />
                        ) : null}
                      </View>

                      {hasAnyQuantity && (ing.amount || ing.unit) ? (
                        <View style={styles.qtyWrap}>
                          {ing.amount ? (
                            <Text
                              testID={`ingredient-amount-${ing.globalIndex}`}
                              style={[styles.amountText, isChecked && styles.textChecked]}
                            >
                              {ing.amount}
                            </Text>
                          ) : null}
                          {ing.unit ? (
                            <Text style={[styles.unitText, isChecked && styles.textChecked]}>
                              {ing.unit}
                            </Text>
                          ) : null}
                        </View>
                      ) : null}

                      <Text style={[styles.ingredientName, isChecked && styles.textChecked]}>
                        {ing.item}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
        </Card>
      ) : isOwnerDraft && onEditRecipe ? (
        <PressableScale
          testID="draft-add-ingredients-btn"
          accessibilityRole="button"
          accessibilityLabel="הוספת מצרכים"
          onPress={onEditRecipe}
          style={styles.addSectionCard}
        >
          <View style={styles.addSectionTextCol}>
            <Text style={styles.addSectionTitle}>הוספת מצרכים</Text>
            <Text style={styles.addSectionSub}>לחצו להוספת רשימת המצרכים למתכון</Text>
          </View>
          <View style={styles.addSectionPlus}>
            <Ionicons name="add" size={20} color={colors.primaryDark} />
          </View>
        </PressableScale>
      ) : null}

      {/* Preparation Instructions (Flat or Multi-Stage) */}
      {instructionStages.length > 0 ? (
        <Card style={styles.sectionCard}>
          <View style={styles.instructionsHeaderRow}>
            <Text style={styles.sectionTitle}>הוראות הכנה</Text>
            {activeStepIndex >= 0 && cookSteps.length > 0 ? (
              <Badge
                label={`שלב ${Math.min(activeStepIndex + 1, cookSteps.length)} מתוך ${cookSteps.length}`}
                tone="success"
              />
            ) : null}
          </View>

          <View style={styles.stagesList}>
            {instructionStages.map((stage) => (
              <View key={`stage-${stage.stageIndex}`} style={styles.stageBlock}>
                {stage.title ? (
                  <View
                    testID={`stage-header-${stage.stageIndex}`}
                    collapsable={false}
                    style={styles.stageHeaderRow}
                  >
                    <Text style={styles.stageNumLabel} maxFontSizeMultiplier={1.25}>
                      {`שלב ${String(stage.stageIndex + 1).padStart(2, '0')}`}
                    </Text>
                    <Text style={styles.stageTitle}>{stage.title}</Text>
                  </View>
                ) : null}

                <View style={styles.stepsList}>
                  {stage.steps.map((step, idxInStage) => {
                    const isActive = activeStepIndex === step.stepIndex;
                    return (
                      <Pressable
                        key={`step-${step.stepIndex}`}
                        testID={`instruction-step-${step.stepIndex}`}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isActive }}
                        onPress={() => handleStepPress(step.stepIndex)}
                        style={[
                          styles.stepRow,
                          idxInStage === 0 && styles.stepRowFirst,
                          isActive && styles.stepRowActive,
                        ]}
                      >
                        <View style={[styles.stepNumBadge, isActive && styles.stepNumBadgeActive]}>
                          <Text
                            style={[styles.stepNumText, isActive && styles.stepNumTextActive]}
                            allowFontScaling={false}
                          >
                            {String(step.localNumber).padStart(2, '0')}
                          </Text>
                        </View>
                        <Text
                          style={[
                            styles.stepText,
                            cookMode && styles.stepTextCookMode,
                            isActive && styles.stepTextActive,
                          ]}
                        >
                          {step.text}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))}
          </View>
        </Card>
      ) : isOwnerDraft && onEditRecipe && stepMedia.length === 0 ? (
        <PressableScale
          testID="draft-add-instructions-btn"
          accessibilityRole="button"
          accessibilityLabel="הוספת הוראות הכנה"
          onPress={onEditRecipe}
          style={styles.addSectionCard}
        >
          <View style={styles.addSectionTextCol}>
            <Text style={styles.addSectionTitle}>הוספת הוראות הכנה</Text>
            <Text style={styles.addSectionSub}>לחצו להוספת שלבי ההכנה למתכון</Text>
          </View>
          <View style={styles.addSectionPlus}>
            <Ionicons name="add" size={20} color={colors.primaryDark} />
          </View>
        </PressableScale>
      ) : null}

      {/* Step Media Carousel ("טיפים מצולמים:") */}
      {stepMedia.length > 0 ? (
        <View testID="recipe-step-media-list" collapsable={false} style={styles.sectionBlock}>
          <Text style={styles.blockHeading}>טיפים מצולמים:</Text>
          <HorizontalFadeScroll
            containerStyle={styles.stepMediaBleed}
            contentContainerStyle={styles.stepMediaScroll}
          >
            {stepMedia.map((media, idx) => (
              <PressableScale
                key={media.id}
                variant="card"
                testID={`recipe-step-media-item-${idx}`}
                accessibilityRole="button"
                accessibilityLabel={
                  media.caption ||
                  (media.type === 'video' ? `סרטון הדרכה ${idx + 1}` : `תמונת הדרכה ${idx + 1}`)
                }
                onPress={() => handlePressStepMedia(idx)}
                style={[styles.stepMediaCard, shadows.level1]}
              >
                <View style={styles.stepMediaThumbWrap}>
                  {media.type === 'video' ? (
                    <View style={styles.videoThumbBox}>
                      <View style={styles.videoPlayCircle}>
                        <Ionicons name="play" size={26} color={colors.buttonColor} />
                      </View>
                      <View style={styles.mediaTypePill}>
                        <Ionicons name="videocam-outline" size={12} color={colors.buttonColor} />
                        <Text style={styles.mediaTypeText} maxFontSizeMultiplier={1.2}>
                          סרטון
                        </Text>
                      </View>
                    </View>
                  ) : (
                    <>
                      <Image
                        source={{ uri: media.uri }}
                        style={styles.stepMediaImage}
                        contentFit="cover"
                        cachePolicy="memory-disk"
                        transition={180}
                      />
                      <View style={styles.mediaTypePill}>
                        <Ionicons name="expand-outline" size={12} color={colors.buttonColor} />
                      </View>
                    </>
                  )}
                </View>

                {media.caption ? (
                  <Text style={styles.stepMediaCaption} numberOfLines={3}>
                    {media.caption}
                  </Text>
                ) : null}
              </PressableScale>
            ))}
          </HorizontalFadeScroll>
        </View>
      ) : null}

      {/* Family Notes ("הערות:") */}
      {nonEmptyComments.length > 0 ? (
        <Card testID="recipe-comments-section" style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>הערות:</Text>
          <View style={styles.commentsList}>
            {nonEmptyComments.map((comment, idx) => (
              <View
                key={`comment-${idx}`}
                style={[
                  styles.commentRow,
                  idx === nonEmptyComments.length - 1 && styles.commentRowLast,
                ]}
              >
                <View style={styles.commentBullet} />
                <Text style={styles.commentText}>{comment}</Text>
              </View>
            ))}
          </View>
        </Card>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  headerBlock: {
    gap: 4,
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 12,
  },
  categoryText: {
    fontSize: 13,
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
    includeFontPadding: false,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  title: {
    fontSize: 38,
    ...fontStyles.display,
    color: colors.ink,
    lineHeight: 42,
    textAlign: 'left',
  },
  titleFlex: {
    flex: 1,
  },
  titleEndAction: {
    paddingTop: 2,
    flexShrink: 0,
  },
  descWrap: {
    gap: spacing.xs,
  },
  description: {
    fontSize: typeScale.step1,
    ...fontStyles.body,
    color: colors.ink3,
    lineHeight: 24,
    textAlign: 'left',
  },
  showMoreBtn: {
    alignSelf: 'flex-start',
    paddingVertical: 2,
  },
  showMoreText: {
    fontSize: 13.5,
    ...fontStyles.bodyBold,
    color: colors.primary,
    includeFontPadding: false,
  },
  metaStrip: {
    backgroundColor: colors.surface1,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.hairline,
    overflow: 'hidden',
  },
  metaCellsRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  metaCell: {
    flex: 1,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  metaCellBorderEnd: {
    borderEndWidth: 1,
    borderEndColor: colors.hairline,
  },
  metaKey: {
    fontSize: 11,
    ...fontStyles.bodyMedium,
    color: colors.ink3,
    includeFontPadding: false,
  },
  metaVal: {
    fontSize: typeScale.step1,
    ...fontStyles.heading,
    color: colors.ink,
    textAlign: 'center',
    includeFontPadding: false,
  },
  attributionRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
    backgroundColor: colors.surface0,
  },
  attributionRowPressed: {
    backgroundColor: colors.surface2,
  },
  attributionLabel: {
    fontSize: 12,
    ...fontStyles.bodyBold,
    color: colors.ink4,
    includeFontPadding: false,
  },
  attributionText: {
    flex: 1,
    fontSize: 12.5,
    ...fontStyles.body,
    color: colors.ink3,
    textAlign: 'left',
    lineHeight: 18,
  },
  attributionLink: {
    color: colors.primaryDark,
    textDecorationLine: 'underline',
  },
  sectionCard: {
    gap: spacing.md,
    padding: spacing.lg,
  },
  sectionTitle: {
    fontSize: typeScale.step3,
    ...fontStyles.heading,
    color: colors.ink,
    textAlign: 'left',
  },
  ingredientsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.sm,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  ingredientsTitleCol: {
    gap: 2,
  },
  resetServingsLink: {
    fontSize: 12,
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
    includeFontPadding: false,
  },
  servingsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  servingsUnitLabel: {
    fontSize: 13,
    ...fontStyles.bodyMedium,
    color: colors.ink3,
    includeFontPadding: false,
  },
  stepperPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface2,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    padding: 3,
    gap: 2,
  },
  stepperBtn: {
    width: 32,
    height: 32,
    borderRadius: radii.pill,
    backgroundColor: colors.surface1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperBtnDisabled: {
    opacity: 0.4,
  },
  servingsInput: {
    minWidth: 38,
    paddingHorizontal: 4,
    paddingVertical: 2,
    fontSize: typeScale.step0,
    ...fontStyles.bodyBold,
    color: colors.ink,
    textAlign: 'center',
    includeFontPadding: false,
  },
  ingredientsList: {
    gap: 6,
  },
  ingredientSectionWrap: {
    gap: 1,
  },
  ingredientSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: 2,
    marginBottom: 2,
  },
  ingredientSectionDot: {
    width: 7,
    height: 7,
    borderRadius: radii.pill,
    backgroundColor: colors.primaryBright,
  },
  ingredientSectionTitle: {
    fontSize: 13,
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
    textAlign: 'left',
    includeFontPadding: false,
  },
  ingredientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
    minHeight: 34,
  },
  ingredientRowLast: {
    borderBottomWidth: 0,
  },
  checkboxBox: {
    width: 21,
    height: 21,
    borderRadius: radii.xs,
    borderWidth: 1.5,
    borderColor: colors.hairlineStrong,
    backgroundColor: colors.surface1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxBoxChecked: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  qtyWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minWidth: 64,
    flexShrink: 0,
  },
  amountText: {
    fontSize: 14,
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
    writingDirection: 'ltr',
    includeFontPadding: false,
  },
  unitText: {
    fontSize: 13.5,
    ...fontStyles.bodyMedium,
    color: colors.ink3,
  },
  ingredientName: {
    flex: 1,
    fontSize: typeScale.step0,
    ...fontStyles.body,
    color: colors.ink,
    lineHeight: 22,
    textAlign: 'left',
  },
  textChecked: {
    color: colors.ink4,
    textDecorationLine: 'line-through',
  },
  instructionsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  stagesList: {
    gap: 10,
  },
  stageBlock: {
    gap: 4,
  },
  stageHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingBottom: 4,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  stageNumLabel: {
    fontSize: 11.5,
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
    backgroundColor: statusColors.approvedBg,
    borderRadius: radii.pill,
    paddingVertical: 3,
    paddingHorizontal: 9,
    includeFontPadding: false,
  },
  stageTitle: {
    flex: 1,
    fontSize: typeScale.step1,
    ...fontStyles.heading,
    color: colors.ink,
    textAlign: 'left',
  },
  stepsList: {
    gap: 2,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    paddingVertical: 6,
    paddingHorizontal: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
    borderRadius: radii.md,
  },
  stepRowFirst: {
    borderTopWidth: 0,
  },
  stepRowActive: {
    backgroundColor: statusColors.approvedBg,
  },
  stepNumBadge: {
    width: 30,
    height: 30,
    borderRadius: radii.pill,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  stepNumBadgeActive: {
    backgroundColor: colors.primaryDark,
  },
  stepNumText: {
    fontSize: 13,
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
    includeFontPadding: false,
  },
  stepNumTextActive: {
    color: colors.buttonColor,
  },
  stepText: {
    flex: 1,
    fontSize: typeScale.step0,
    ...fontStyles.body,
    color: colors.ink2,
    lineHeight: 25,
    textAlign: 'left',
  },
  stepTextCookMode: {
    fontSize: 17.5,
    lineHeight: 29,
  },
  stepTextActive: {
    ...fontStyles.bodyMedium,
    color: colors.ink,
  },
  sectionBlock: {
    gap: spacing.md,
  },
  blockHeading: {
    fontSize: typeScale.step2,
    ...fontStyles.heading,
    color: colors.ink,
    textAlign: 'left',
  },
  stepMediaBleed: {
    marginHorizontal: -spacing.md,
  },
  stepMediaScroll: {
    gap: spacing.md,
    paddingVertical: 2,
    paddingHorizontal: spacing.md,
  },
  stepMediaCard: {
    width: 230,
    backgroundColor: colors.surface1,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.hairline,
    overflow: 'hidden',
  },
  stepMediaThumbWrap: {
    width: '100%',
    height: 150,
    backgroundColor: colors.surface2,
    position: 'relative',
  },
  stepMediaImage: {
    width: '100%',
    height: '100%',
  },
  videoThumbBox: {
    flex: 1,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoPlayCircle: {
    width: 54,
    height: 54,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mediaTypePill: {
    position: 'absolute',
    bottom: spacing.sm,
    end: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: statusColors.darkScrim,
    borderRadius: radii.pill,
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  mediaTypeText: {
    color: colors.buttonColor,
    fontSize: 11.5,
    ...fontStyles.bodyBold,
    includeFontPadding: false,
  },
  stepMediaCaption: {
    padding: spacing.md,
    fontSize: 13.5,
    ...fontStyles.body,
    color: colors.ink2,
    lineHeight: 20,
    textAlign: 'left',
  },
  commentsList: {
    gap: 2,
  },
  commentRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  commentRowLast: {
    borderBottomWidth: 0,
  },
  commentBullet: {
    width: 7,
    height: 7,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    marginTop: 9,
  },
  commentText: {
    flex: 1,
    fontSize: typeScale.step0,
    ...fontStyles.body,
    color: colors.ink2,
    lineHeight: 23,
    textAlign: 'left',
  },
  mealOnlyRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  attributionRowNoBorder: {
    borderTopWidth: 0,
  },
  addSectionCard: {
    backgroundColor: colors.surface1,
    borderRadius: radii.lg,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.primaryBright,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  addSectionTextCol: {
    flex: 1,
    gap: 2,
  },
  addSectionTitle: {
    fontSize: typeScale.step0,
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
    textAlign: 'left',
  },
  addSectionSub: {
    fontSize: typeScale.stepMinus1,
    ...fontStyles.body,
    color: colors.ink3,
    textAlign: 'left',
  },
  addSectionPlus: {
    width: 32,
    height: 32,
    borderRadius: radii.pill,
    backgroundColor: statusColors.approvedBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
