import {
  getRecipeCompleteness,
  isDraftRecipe,
  isRecipeComplete,
  validateRecipeData,
} from '../../../packages/cookbook-core/recipe-utils/recipe-data-utils.js';
import {
  buildLibraryViews,
  LIBRARY_VIEW,
} from '../../../packages/cookbook-core/recipe-utils/library-views.js';

const COMPLETE_RECIPE = {
  id: 'r1',
  name: 'פסטה שמנת פטריות',
  category: 'main-courses',
  difficulty: 'קלה',
  prepTime: 20,
  waitTime: 10,
  servings: 4,
  ingredients: [{ item: 'פסטה', amount: '500', unit: 'גרם' }],
  instructions: ['מבשלים את הפסטה עד אל דנטה'],
  visibility: 'private',
  stage: 'tested',
};

describe('getRecipeCompleteness & isDraftRecipe (#434)', () => {
  test('marks a complete recipe as complete with empty summary', () => {
    const res = getRecipeCompleteness(COMPLETE_RECIPE);
    expect(res.isComplete).toBe(true);
    expect(res.missingCount).toBe(0);
    expect(res.missingFields).toEqual([]);
    expect(res.summary).toBe('');
    expect(isRecipeComplete(COMPLETE_RECIPE)).toBe(true);
    expect(isDraftRecipe(COMPLETE_RECIPE)).toBe(false);
  });

  test('supports ingredientSections, stages, and mediaInstructions', () => {
    const structured = {
      ...COMPLETE_RECIPE,
      ingredients: undefined,
      ingredientSections: [{ title: 'רוטב', items: [{ item: 'שמנת', amount: '1', unit: 'מיכל' }] }],
      instructions: undefined,
      stages: [{ title: 'הכנה', instructions: ['מערבבים'] }],
    };
    expect(isRecipeComplete(structured)).toBe(true);

    const mediaRecipe = {
      ...COMPLETE_RECIPE,
      instructions: [],
      mediaInstructions: [{ type: 'image', url: 'https://example.com/step.jpg' }],
    };
    expect(isRecipeComplete(mediaRecipe)).toBe(true);
  });

  test('formats concise Hebrew summary for 1, 2, and 3+ missing fields', () => {
    const missing1 = getRecipeCompleteness({ ...COMPLETE_RECIPE, category: '' });
    expect(missing1.isComplete).toBe(false);
    expect(missing1.missingCount).toBe(1);
    expect(missing1.summary).toBe('חסר: קטגוריה');

    const missing2 = getRecipeCompleteness({
      ...COMPLETE_RECIPE,
      category: '',
      prepTime: 0,
    });
    expect(missing2.missingCount).toBe(2);
    expect(missing2.summary).toBe('חסרים: קטגוריה וזמן הכנה');

    const missingMany = getRecipeCompleteness({ name: 'טיוטה מהירה' });
    expect(missingMany.missingCount).toBe(6);
    expect(missingMany.summary).toBe('חסרים 6 פרטים להשלמה');
  });

  test('never marks published recipes as drafts', () => {
    const publishedIncomplete = { name: 'מתכון ותיק', visibility: 'published' };
    expect(isDraftRecipe(publishedIncomplete)).toBe(false);
    expect(isDraftRecipe({ name: 'מתכון חלקי', visibility: 'private' })).toBe(true);
  });
});

describe('validateRecipeData draft vs publish modes (#434)', () => {
  test('draft mode allows name-only private recipes', () => {
    const res = validateRecipeData({ name: 'טיוטה מהירה' }, { mode: 'draft' });
    expect(res.isValid).toBe(true);
    expect(res.errors).toEqual({});
  });

  test('draft mode still requires name and validates provided optional field formats', () => {
    const noName = validateRecipeData({ name: '   ' }, { mode: 'draft' });
    expect(noName.isValid).toBe(false);
    expect(noName.errors.name).toBeTruthy();

    const badOptional = validateRecipeData(
      { name: 'פסטה', category: 'not-a-category', prepTime: -5, servings: 0 },
      { mode: 'draft' },
    );
    expect(badOptional.isValid).toBe(false);
    expect(badOptional.errors.category).toBeTruthy();
    expect(badOptional.errors.prepTime).toBeTruthy();
    expect(badOptional.errors.servings).toBeTruthy();
  });

  test('publish mode (default) still enforces all required fields', () => {
    const res = validateRecipeData({ name: 'טיוטה מהירה' });
    expect(res.isValid).toBe(false);
    expect(res.errors.category).toBeTruthy();
    expect(res.errors.prepTime).toBeTruthy();
    expect(res.errors.difficulty).toBeTruthy();
    expect(res.errors.servings).toBeTruthy();
    expect(res.errors.ingredientsRequired).toBe(true);
  });
});

describe('buildLibraryViews drafts bucket (#434)', () => {
  test('includes only incomplete private recipes in LIBRARY_VIEW.DRAFTS', () => {
    const draft1 = { id: 'd1', name: 'טיוטה 1', visibility: 'private', stage: 'to-try' };
    const draft2 = { id: 'd2', name: 'טיוטה 2', visibility: 'private', stage: 'tested' };
    const published = { ...COMPLETE_RECIPE, id: 'p1', visibility: 'published' };

    const views = buildLibraryViews([COMPLETE_RECIPE, draft1, draft2, published], [], []);
    expect(views[LIBRARY_VIEW.DRAFTS].map((r) => r.id)).toEqual(['d1', 'd2']);
  });
});
