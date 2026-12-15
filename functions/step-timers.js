/**
 * AI-verified recipe step timers extraction for Cloud Functions (Issue #481).
 *
 * Triggered on `recipes/{recipeId}` writes (hash-gated so likes, comments,
 * photos, sharing, and metadata-only edits never call Gemini, and writing
 * `stepTimers` back never loops).
 */
const { Type } = require('@google/genai');
const { FieldValue } = require('firebase-admin/firestore');
const { createClient, DEFAULT_GEMINI_MODEL } = require('./utils/gemini/client');

const MIN_STEP_TIMER_SECONDS = 10;
const MAX_STEP_TIMER_SECONDS = 12 * 3600;
const MAX_TIMERS_PER_STEP = 3;
const STEP_TIMER_MODEL = DEFAULT_GEMINI_MODEL;

const STEP_TIMERS_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          stepIndex: {
            type: Type.INTEGER,
            description: '0-based index of the step containing the timer.',
          },
          seconds: {
            type: Type.INTEGER,
            description:
              'Duration in seconds. For ranges like 15-20 minutes, use the lower bound (900).',
          },
          maxSeconds: {
            type: Type.INTEGER,
            description: 'Optional upper bound in seconds when the step specifies a range.',
          },
          label: {
            type: Type.STRING,
            description:
              'Short 1-2 word Hebrew action label (e.g. "אפייה", "בישול", "התפחה", "צינון", "טיגון").',
          },
        },
        required: ['stepIndex', 'seconds', 'label'],
      },
    },
  },
  required: ['items'],
};

/**
 * Flattens `instructionStages` or `instructions` into canonical 0-indexed steps.
 * Must match `packages/cookbook-core/recipe-utils/step-timers.js#flattenRecipeSteps`.
 *
 * @param {Object} recipe
 * @returns {Array<{ stepIndex: number, text: string, stageTitle?: string }>}
 */
function flattenRecipeSteps(recipe) {
  if (!recipe || typeof recipe !== 'object') return [];
  const out = [];
  const stages =
    Array.isArray(recipe.stages) && recipe.stages.length > 0
      ? recipe.stages
      : Array.isArray(recipe.instructionStages) && recipe.instructionStages.length > 0
        ? recipe.instructionStages
        : null;
  if (stages) {
    for (const stage of stages) {
      const stageTitle = typeof stage?.title === 'string' ? stage.title.trim() : '';
      const list = Array.isArray(stage?.instructions) ? stage.instructions : [];
      for (const raw of list) {
        const text = typeof raw === 'string' ? raw.trim() : '';
        if (!text) continue;
        out.push({
          stepIndex: out.length,
          text,
          ...(stageTitle ? { stageTitle } : {}),
        });
      }
    }
    return out;
  }
  if (Array.isArray(recipe.instructions)) {
    for (const raw of recipe.instructions) {
      const text = typeof raw === 'string' ? raw.trim() : '';
      if (!text) continue;
      out.push({ stepIndex: out.length, text });
    }
  }
  return out;
}

/**
 * Deterministic FNV-1a 32-bit hex hash of normalized step texts.
 * Must match `packages/cookbook-core/recipe-utils/step-timers.js#computeInstructionsHash`.
 *
 * @param {Array<string | { text?: string }>} steps
 * @returns {string}
 */
function computeInstructionsHash(steps) {
  const normalized = (Array.isArray(steps) ? steps : [])
    .map((s) => (typeof s === 'string' ? s : s?.text || '').trim().replace(/\s+/g, ' '))
    .join('\n');
  let hash = 0x811c9dc5;
  for (let i = 0; i < normalized.length; i += 1) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function sanitizeStepTimerItems(rawItems, stepCount) {
  if (!Array.isArray(rawItems) || stepCount <= 0) return [];
  const perStepCount = new Map();
  const seen = new Set();
  const cleaned = [];

  for (const raw of rawItems) {
    const stepIndex = Number(raw?.stepIndex);
    const seconds = Math.round(Number(raw?.seconds));
    if (!Number.isInteger(stepIndex) || stepIndex < 0 || stepIndex >= stepCount) continue;
    if (
      !Number.isFinite(seconds) ||
      seconds < MIN_STEP_TIMER_SECONDS ||
      seconds > MAX_STEP_TIMER_SECONDS
    ) {
      continue;
    }

    const currentCount = perStepCount.get(stepIndex) || 0;
    if (currentCount >= MAX_TIMERS_PER_STEP) continue;

    const dedupeKey = `${stepIndex}:${seconds}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const maxSecRaw = Math.round(Number(raw?.maxSeconds));
    const maxSeconds =
      Number.isFinite(maxSecRaw) && maxSecRaw > seconds && maxSecRaw <= MAX_STEP_TIMER_SECONDS
        ? maxSecRaw
        : undefined;
    const label =
      typeof raw?.label === 'string' ? raw.label.trim().replace(/\s+/g, ' ').slice(0, 28) : '';

    cleaned.push({
      stepIndex,
      seconds,
      ...(maxSeconds ? { maxSeconds } : {}),
      label,
    });
    perStepCount.set(stepIndex, currentCount + 1);
  }

  cleaned.sort((a, b) => a.stepIndex - b.stepIndex);
  return cleaned;
}

/**
 * Calls Gemini Flash to extract actionable kitchen timers for each step of a recipe.
 *
 * @param {string} recipeName
 * @param {Array<{ stepIndex: number, text: string }>} steps
 * @param {{ client?: Object }} [options]
 * @returns {Promise<Array<{ stepIndex: number, seconds: number, maxSeconds?: number, label: string }>>}
 */
async function extractStepTimersWithAI(recipeName, steps, options = {}) {
  if (!Array.isArray(steps) || steps.length === 0) return [];
  const client = options.client || createClient();

  const numberedSteps = steps.map((s) => `[${s.stepIndex}] ${s.text}`).join('\n');
  const prompt = [
    'You extract actionable kitchen timers from recipe preparation steps.',
    `Recipe name: ${recipeName || 'מתכון'}`,
    '',
    'Rules:',
    '- Return a timer ONLY when a step mentions an explicit time duration between 10 seconds and 12 hours (e.g. "25 דקות", "חצי שעה", "15-20 דקות", "30 שניות", "שעה וחצי", "9 שעות").',
    '- For a range like "15-20 דקות", set "seconds" to the lower bound (900) and "maxSeconds" to the upper bound (1200).',
    '- Provide a short, natural 1-2 word Hebrew "label" for the timer (e.g. "אפייה", "בישול", "צלייה", "התפחה", "צינון", "טיגון", "צמצום רוטב"). Do NOT include the recipe name or step number in the label.',
    '- Ignore oven temperatures ("180 מעלות"), ingredient quantities ("2 כוסות", "500 גרם"), vague phrases with no duration ("כמה דקות", "עד שמזהיב"), and overnight chills with no explicit hours ("לילה שלם").',
    '- If no step contains an actionable timer, return {"items": []}.',
    '',
    'Steps (0-indexed):',
    numberedSteps,
  ].join('\n');

  const response = await client.models.generateContent({
    model: STEP_TIMER_MODEL,
    contents: prompt,
    config: {
      temperature: 0,
      responseMimeType: 'application/json',
      responseSchema: STEP_TIMERS_RESPONSE_SCHEMA,
    },
  });

  const text = response?.text;
  if (!text) {
    throw new Error('Gemini returned empty text for stepTimers extraction');
  }
  const parsed = JSON.parse(text);
  return sanitizeStepTimerItems(parsed?.items, steps.length);
}

/**
 * Hash-gated Firestore write handler for `recipes/{recipeId}`.
 *
 * @param {Object} afterData - Recipe document data after write.
 * @param {Object} docRef - Firestore DocumentReference.
 * @param {{ client?: Object }} [options]
 * @returns {Promise<{ skipped: boolean, reason?: string, count?: number }>}
 */
async function syncRecipeStepTimers(afterData, docRef, options = {}) {
  if (!afterData || typeof afterData !== 'object') {
    return { skipped: true, reason: 'deleted' };
  }

  const steps = flattenRecipeSteps(afterData);
  if (steps.length === 0) {
    return { skipped: true, reason: 'no_steps' };
  }

  const instructionsHash = computeInstructionsHash(steps);
  if (afterData.stepTimers?.instructionsHash === instructionsHash) {
    return { skipped: true, reason: 'hash_match' };
  }

  const items = await extractStepTimersWithAI(afterData.name || '', steps, options);
  await docRef.update({
    stepTimers: {
      instructionsHash,
      items,
      updatedAt: FieldValue.serverTimestamp(),
    },
  });

  return { skipped: false, count: items.length };
}

module.exports = {
  MIN_STEP_TIMER_SECONDS,
  MAX_STEP_TIMER_SECONDS,
  MAX_TIMERS_PER_STEP,
  flattenRecipeSteps,
  computeInstructionsHash,
  sanitizeStepTimerItems,
  extractStepTimersWithAI,
  syncRecipeStepTimers,
};
