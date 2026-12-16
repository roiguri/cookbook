/**
 * Shared recipe step timer formatting, hashing, and DB-backed resolver (Issue #481).
 *
 * Suggested timers are extracted & verified by the hash-gated Cloud Function on
 * `recipes/{recipeId}` writes and persisted on `recipe.stepTimers`. Clients never
 * run heuristic regex parsing on-device; they read `recipe.stepTimers` when its
 * `instructionsHash` matches the current flattened steps.
 */

export const MIN_STEP_TIMER_SECONDS = 10;
export const MAX_STEP_TIMER_SECONDS = 12 * 3600; // 12 hours
export const MAX_TIMERS_PER_STEP = 3;

/**
 * Formats a duration in seconds as a compact Hebrew pill label (e.g. "15 דק׳", "שעה וחצי", "30 שנ׳").
 * @param {number} totalSeconds
 * @returns {string}
 */
export function formatCompactTimerDuration(totalSeconds) {
  const sec = Math.max(0, Math.round(Number(totalSeconds) || 0));
  if (sec < 60) {
    return `${sec} שנ׳`;
  }
  const totalMinutes = Math.round(sec / 60);
  if (totalMinutes === 1) return 'דקה';
  if (totalMinutes < 60) return `${totalMinutes} דק׳`;
  if (totalMinutes === 60) return 'שעה';
  if (totalMinutes === 90) return 'שעה וחצי';
  if (totalMinutes === 120) return 'שעתיים';
  const hours = Math.floor(totalMinutes / 60);
  const remMin = totalMinutes % 60;
  if (remMin === 0) return `${hours} שע׳`;
  return `${hours} שע׳ ${remMin} דק׳`;
}

/**
 * Formats remaining milliseconds into tabular MM:SS or H:MM:SS.
 * @param {number} remainingMs
 * @returns {string}
 */
export function formatTimerCountdown(remainingMs) {
  const totalSec = Math.max(0, Math.ceil((Number(remainingMs) || 0) / 1000));
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

/**
 * Flattens a recipe's `instructionStages` or `instructions` into canonical 0-indexed steps.
 * Must stay identical between Mobile Cook Mode and Cloud Functions so `stepIndex` and
 * `instructionsHash` always match.
 *
 * @param {{ instructionStages?: Array<{ title?: string, instructions?: string[] }>, instructions?: string[] } | null | undefined} recipe
 * @returns {Array<{ stepIndex: number, text: string, stageTitle?: string }>}
 */
export function flattenRecipeSteps(recipe) {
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
 * Deterministic FNV-1a 32-bit hex hash of normalized instruction step texts.
 * Guards against Cloud Function write loops and stale stepTimers after edits.
 *
 * @param {Array<string | { text?: string }>} steps
 * @returns {string}
 */
export function computeInstructionsHash(steps) {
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

/**
 * Resolves DB-persisted `recipe.stepTimers` per step index when its `instructionsHash`
 * matches the current steps. Returns an empty Map if absent or stale.
 *
 * @param {{ stepTimers?: { instructionsHash?: string, items?: Array<{ stepIndex: number, seconds: number, maxSeconds?: number, label?: string }> } } | null | undefined} recipe
 * @param {Array<{ stepIndex: number, text: string }>} steps
 * @returns {Map<number, Array<{ seconds: number, maxSeconds?: number, chipLabel: string, label: string }>>}
 */
export function resolveStepTimersForRecipe(recipe, steps) {
  const byStep = new Map();
  const safeSteps = Array.isArray(steps) ? steps : [];
  if (safeSteps.length === 0) return byStep;

  const currentHash = computeInstructionsHash(safeSteps);
  const cached = recipe?.stepTimers;
  if (
    !cached ||
    typeof cached.instructionsHash !== 'string' ||
    cached.instructionsHash !== currentHash ||
    !Array.isArray(cached.items)
  ) {
    return byStep;
  }

  for (const item of cached.items) {
    const idx = Number(item?.stepIndex);
    const sec = Math.round(Number(item?.seconds));
    if (!Number.isInteger(idx) || idx < 0 || idx >= safeSteps.length) continue;
    if (!Number.isFinite(sec) || sec < MIN_STEP_TIMER_SECONDS || sec > MAX_STEP_TIMER_SECONDS) {
      continue;
    }
    const list = byStep.get(idx) || [];
    if (list.length >= MAX_TIMERS_PER_STEP) continue;
    const maxSec =
      Number.isFinite(Number(item?.maxSeconds)) && Number(item.maxSeconds) > sec
        ? Math.round(Number(item.maxSeconds))
        : undefined;
    list.push({
      seconds: sec,
      ...(maxSec ? { maxSeconds: maxSec } : {}),
      chipLabel: formatCompactTimerDuration(sec),
      label: typeof item?.label === 'string' ? item.label.trim().slice(0, 28) : '',
    });
    byStep.set(idx, list);
  }

  return byStep;
}
