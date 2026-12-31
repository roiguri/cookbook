// Hebrew units the model should use. Mirrors HEBREW_UNITS in
// src/js/utils/recipes/recipe-ingredients-utils.js — keep the two in sync.
const HEBREW_UNITS = [
  'כוס',
  'כוסות',
  'כף',
  'כפות',
  'כפית',
  'כפיות',
  'מ"ל',
  'ליטר',
  'ליטרים',
  'גרם',
  'ק"ג',
  'יחידה',
  'יחידות',
  'חתיכה',
  'חתיכות',
  'פרוסה',
  'פרוסות',
  'ענף',
  'ענפים',
  'שקית',
  'קופסה',
  'צרור',
  'קורט',
];

const ITEM_DESCRIPTION =
  'The ingredient name in Hebrew. When there is no numeric quantity, keep the ' +
  'qualifier in the name (e.g. "מלח לפי הטעם", "שמן לטיגון").';

const AMOUNT_DESCRIPTION =
  'Quantity as a number: convert fractions/mixed numbers to decimals ' +
  '(½→0.5, ⅓→0.333, 1 ½→1.5). For a range ("2-3") use the lower value. ' +
  'null only when the source gives no quantity at all ("to taste", "for frying").';

const UNIT_DESCRIPTION =
  'Unit of measurement in Hebrew (e.g. כוס, כף, כפית, גרם, מ"ל). null for ' +
  'countable items with no unit ("3 ביצים") and when there is no amount.';

const INGREDIENT_ITEM_SCHEMA = {
  type: 'object',
  properties: {
    item: {
      type: 'string',
      description: ITEM_DESCRIPTION,
      nullable: false,
    },
    amount: {
      type: 'number',
      description: AMOUNT_DESCRIPTION,
      nullable: true,
    },
    unit: {
      type: 'string',
      description: UNIT_DESCRIPTION,
      nullable: true,
    },
  },
  propertyOrdering: ['item', 'amount', 'unit'],
  required: ['item', 'amount', 'unit'],
};

const RECIPE_SCHEMA = {
  description: 'Recipe data extraction schema',
  type: 'object',
  properties: {
    name: {
      type: 'string',
      description: 'The name of the recipe',
      nullable: false,
    },
    description: {
      type: 'string',
      description: 'A short description of the recipe',
      nullable: true,
    },
    prepTime: {
      type: 'integer',
      description:
        'Active hands-on preparation time in minutes. Infer it from the steps when they ' +
        'give indicators; null when nothing in the source supports a number.',
      nullable: true,
    },
    waitTime: {
      type: 'integer',
      description:
        'Passive time in minutes (baking, cooking, rising, chilling, marinating), summed ' +
        'across the durations the steps mention. 0 when the recipe clearly has no passive ' +
        'time; null when nothing in the source supports a number.',
      nullable: true,
    },
    servings: {
      type: 'integer',
      description:
        'Number of servings. Infer it when the source gives indicators (e.g. "for a 24cm ' +
        'pan", "makes 20 cookies"); null otherwise.',
      nullable: true,
    },
    difficulty: {
      type: 'string',
      description:
        'Difficulty level in Hebrew. Infer from recipe complexity if not explicitly stated: קלה (few ingredients, simple techniques), בינונית (moderate effort), קשה (many steps, advanced techniques)',
      enum: ['קלה', 'בינונית', 'קשה'],
      nullable: false,
    },
    category: {
      type: 'string',
      description:
        'Recipe category ID. MUST be one of the allowed values. Infer based on recipe type if not explicitly stated.',
      enum: [
        'appetizers',
        'main-courses',
        'side-dishes',
        'soups-stews',
        'salads',
        'desserts',
        'breakfast-brunch',
        'breads-pastries',
        'snacks',
        'beverages',
      ],
      nullable: false,
    },
    mainIngredient: {
      type: 'string',
      description:
        'The primary/main ingredient of the recipe (e.g., chicken, pasta, chocolate). Infer from the most prominent ingredient if not stated.',
      nullable: true,
    },
    ingredients: {
      type: 'array',
      description: 'List of ingredients (Flat list). Use ONLY if there are no sections.',
      items: INGREDIENT_ITEM_SCHEMA,
      nullable: true,
    },
    ingredientSections: {
      type: 'array',
      description:
        'List of ingredient sections (e.g. for "Cake", "Frosting"). Use ONLY if there are sections.',
      items: {
        type: 'object',
        properties: {
          title: {
            type: 'string',
            description: 'Section title',
            nullable: false,
          },
          items: {
            type: 'array',
            description: 'Ingredients in this section',
            items: INGREDIENT_ITEM_SCHEMA,
          },
        },
        propertyOrdering: ['title', 'items'],
        required: ['title', 'items'],
      },
      nullable: true,
    },
    instructions: {
      type: 'array',
      description: 'List of instruction steps (Flat list). Use ONLY if there are no stages.',
      items: {
        type: 'string',
        description: 'A single instruction step',
      },
      nullable: true,
    },
    stages: {
      type: 'array',
      description:
        'List of preparation stages. Use ONLY if the instructions are divided into named stages.',
      items: {
        type: 'object',
        properties: {
          title: {
            type: 'string',
            description: 'Stage title',
            nullable: false,
          },
          instructions: {
            type: 'array',
            description: 'List of instructions for this stage',
            items: { type: 'string' },
          },
        },
        propertyOrdering: ['title', 'instructions'],
        required: ['title', 'instructions'],
      },
      nullable: true,
    },
    comments: {
      type: 'array',
      description: 'Chef notes or comments',
      items: {
        type: 'string',
      },
      nullable: true,
    },
    tags: {
      type: 'array',
      description: 'Tags for the recipe',
      items: {
        type: 'string',
      },
      nullable: true,
    },
  },
  propertyOrdering: [
    'name',
    'description',
    'prepTime',
    'waitTime',
    'servings',
    'difficulty',
    'category',
    'mainIngredient',
    'ingredients',
    'ingredientSections',
    'instructions',
    'stages',
    'comments',
    'tags',
  ],
  required: [
    'name',
    'difficulty',
    'category',
    'ingredients',
    'ingredientSections',
    'instructions',
    'stages',
  ],
};

const DATA_FORMATTING_RULES = `Data Formatting:
- Language: Translate ALL text to Hebrew.
- Ingredients: Split each into item, amount and unit.
  - amount MUST be a number. Convert any fraction or mixed number to a decimal (½ → 0.5, ⅓ → 0.333, 1 ½ → 1.5). For a range ("2-3") use the lower value.
  - unit: a Hebrew measurement unit, preferably one of: ${HEBREW_UNITS.join(', ')}. Use the plural form for amounts above 1 (2 כוסות, 3 כפות). Translate foreign units (cup → כוס, tbsp → כף, tsp → כפית, g → גרם, kg → ק"ג, ml → מ"ל, l → ליטר, pinch → קורט). Never leave the unit empty when the source states one.
  - Countable items with no unit ("3 eggs", "2 onions") get amount and a null unit: { item: "ביצים", amount: 3, unit: null }. Do not write "יחידות" for them.
  - No quantity at all ("salt to taste", "oil for frying"): amount null, unit null, and keep the qualifier in item: { item: "מלח לפי הטעם", amount: null, unit: null }.
- Times (minutes) and servings: use what the source states. When it doesn't, infer only from concrete indicators in the source, and use null when there are none. Do not guess.
  - prepTime: active hands-on work (chopping, mixing, shaping). Infer it when the steps make it reasonably clear; otherwise null.
  - waitTime: passive time (baking, simmering, rising, chilling, marinating). Add up the durations the steps mention ("bake 40 minutes" + "chill 1 hour" → 100). If the source only gives a total time, split it between prepTime and waitTime. 0 when the recipe clearly has no passive time; null when it is unclear.
  - servings: infer it from indicators such as pan size or a stated yield ("makes 20 cookies"); otherwise null.
- Instructions: Split into logical steps.`;

const IMAGE_EXTRACTION_PROMPT = `Extract the complete recipe details from the provided image(s).

CRITICAL RULES FOR STRUCTURE:
1. COMBINE INFORMATION: The images may be pages of the same recipe or different parts. Combine all information into a single recipe.
2. ANALYZE STRUCTURE FIRST: Look specifically for titled sections (e.g., "For the Dough", "For the Sauce", "Preparation", "Baking").
3. FORCE SECTIONS: If ANY titled sections are present in the image for ingredients, you MUST use 'ingredientSections' and set 'ingredients' to null.
4. FORCE STAGES: If ANY titled sections are present for instructions, you MUST use 'stages' and set 'instructions' to null.
5. EXCLUSIVITY: Never populate both flat lists and sections.

REQUIRED METADATA (always populate these based on recipe content):
- category: Choose the BEST matching category from the allowed enum values based on recipe type
- difficulty: Assess complexity based on number of ingredients, steps, and techniques required
- mainIngredient: Identify the primary/central ingredient (in Hebrew)

${DATA_FORMATTING_RULES}`;

const URL_EXTRACTION_PROMPT = `Extract the complete recipe details from the webpage at the provided URL.

CRITICAL RULES FOR STRUCTURE:
1. ANALYZE STRUCTURE FIRST: Look specifically for titled sections (e.g., "For the Dough", "For the Sauce", "Preparation", "Baking").
2. FORCE SECTIONS: If ANY titled sections are present for ingredients, you MUST use 'ingredientSections' and set 'ingredients' to null.
3. FORCE STAGES: If ANY titled sections are present for instructions, you MUST use 'stages' and set 'instructions' to null.
4. EXCLUSIVITY: Never populate both flat lists and sections.

REQUIRED METADATA (always populate these based on recipe content):
- category: Choose the BEST matching category from the allowed enum values based on recipe type
- difficulty: Assess complexity based on number of ingredients, steps, and techniques required
- mainIngredient: Identify the primary/central ingredient (in Hebrew)

${DATA_FORMATTING_RULES}

IMPORTANT: If you cannot find a valid recipe on the page, return a response with name set to null to indicate failure.`;

function validateRecipeData(data) {
  if (!data) return false;
  if (!data.name || data.name.trim() === '') return false;

  const hasIngredients =
    (data.ingredients && data.ingredients.length > 0) ||
    (data.ingredientSections && data.ingredientSections.length > 0);

  const hasInstructions =
    (data.instructions && data.instructions.length > 0) || (data.stages && data.stages.length > 0);

  return hasIngredients || hasInstructions;
}

module.exports = {
  RECIPE_SCHEMA,
  DATA_FORMATTING_RULES,
  IMAGE_EXTRACTION_PROMPT,
  URL_EXTRACTION_PROMPT,
  validateRecipeData,
};
