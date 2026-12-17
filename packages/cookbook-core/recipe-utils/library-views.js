import { calculateTotalTime, isDraftRecipe } from './recipe-data-utils.js';

/**
 * "הספרייה שלי" - shared pure view, source-filter, sort, and legacy-URL helpers
 * for both Mobile and Web (#489).
 *
 *   all     my non-draft recipes + saved + shared + universal to-try, once each, newest first
 *   mine    the recipes I wrote (any stage or visibility)
 *   drafts  my private recipes missing required publish fields (shown via conditional strip)
 *   saved   what I saved - my own saved recipes keep their badges, shared ones their badge
 *   shared  private recipes family shared with me, newest share first
 *   to-try  my non-draft "to-try" recipes + any family recipes I flagged in users/{uid}.toTryIds
 */
export const LIBRARY_VIEW = Object.freeze({
  ALL: 'all',
  MINE: 'mine',
  DRAFTS: 'drafts',
  SAVED: 'saved',
  SHARED: 'shared',
  TO_TRY: 'to-try',
});

export const LIBRARY_SOURCE = Object.freeze({
  ALL: 'all',
  MINE: 'mine',
  SAVED: 'saved',
  SHARED: 'shared',
});

export const LIBRARY_SORT = Object.freeze({
  NEWEST: 'newest',
  FASTEST: 'fastest',
  ALPHA: 'alpha',
});

const timeOf = (r) =>
  r?.creationTime?.toMillis?.() ?? new Date(r?.creationTime ?? 0).getTime() ?? 0;
const newestFirst = (a, b) => timeOf(b) - timeOf(a);

/**
 * @param {Array<Object>} mine - The reader's recipes (with badge fields attached).
 * @param {Array<Object>} saved - The recipes they saved, as loaded (may include their own).
 * @param {Array<Object>} [shared] - Recipes shared with them, each with `sharedBy`.
 * @param {Array<Object>} [toTry] - Recipes flagged in `users/{uid}.toTryIds`.
 * @returns {Record<string, Array<Object>>} One list per LIBRARY_VIEW value.
 */
export function buildLibraryViews(mine = [], saved = [], shared = [], toTry = []) {
  const mineById = new Map(mine.map((r) => [r.id, r]));
  const sharedById = new Map(shared.map((r) => [r.id, r]));
  const drafts = mine.filter((r) => isDraftRecipe(r));
  const draftIds = new Set(drafts.map((r) => r.id));
  const nonDraftMine = mine.filter((r) => !draftIds.has(r.id));

  const enrich = (r) => mineById.get(r.id) || sharedById.get(r.id) || r;
  const savedList = saved.map(enrich);

  const ownToTry = nonDraftMine.filter((r) => r.stage === 'to-try');
  const toTrySeen = new Set(ownToTry.map((r) => r.id));
  const externalToTry = [];
  for (const raw of toTry) {
    if (!raw?.id || draftIds.has(raw.id) || toTrySeen.has(raw.id)) continue;
    toTrySeen.add(raw.id);
    externalToTry.push(enrich(raw));
  }
  const toTryList = [...ownToTry, ...externalToTry].sort(newestFirst);

  const allSeen = new Set();
  const allList = [];
  const pushUnique = (list) => {
    for (const item of list) {
      if (!item?.id || draftIds.has(item.id) || allSeen.has(item.id)) continue;
      allSeen.add(item.id);
      allList.push(item);
    }
  };
  pushUnique(nonDraftMine);
  pushUnique(savedList);
  pushUnique(shared);
  pushUnique(externalToTry);
  allList.sort(newestFirst);

  return {
    [LIBRARY_VIEW.ALL]: allList,
    [LIBRARY_VIEW.MINE]: mine,
    [LIBRARY_VIEW.DRAFTS]: drafts,
    [LIBRARY_VIEW.SAVED]: savedList,
    [LIBRARY_VIEW.SHARED]: shared,
    [LIBRARY_VIEW.TO_TRY]: toTryList,
  };
}

/**
 * Filter a library recipe list by ownership/source (`all | mine | saved | shared`).
 *
 * @param {Array<Object>} recipes
 * @param {string} source
 * @param {{ savedIds?: Set<string> | string[] }} [options]
 * @returns {Array<Object>}
 */
export function filterLibraryBySource(recipes = [], source = LIBRARY_SOURCE.ALL, options = {}) {
  if (!source || source === LIBRARY_SOURCE.ALL) return recipes;
  if (source === LIBRARY_SOURCE.MINE) {
    return recipes.filter((r) => Boolean(r?.ownView));
  }
  if (source === LIBRARY_SOURCE.SHARED) {
    return recipes.filter((r) => Boolean(r?.sharedBy));
  }
  if (source === LIBRARY_SOURCE.SAVED) {
    const savedSet =
      options.savedIds instanceof Set
        ? options.savedIds
        : Array.isArray(options.savedIds)
          ? new Set(options.savedIds)
          : null;
    if (savedSet) {
      return recipes.filter((r) => savedSet.has(r?.id));
    }
    return recipes.filter((r) => !r?.ownView && !r?.sharedBy);
  }
  return recipes;
}

/**
 * Sort a library recipe list (`newest | fastest | alpha`).
 * Returns a new sorted array without mutating the input.
 *
 * @param {Array<Object>} recipes
 * @param {string} sort
 * @returns {Array<Object>}
 */
export function sortLibraryRecipes(recipes = [], sort = LIBRARY_SORT.NEWEST) {
  const copy = [...recipes];
  if (sort === LIBRARY_SORT.FASTEST) {
    return copy.sort((a, b) => {
      const ta = calculateTotalTime(a?.prepTime, a?.waitTime) || Number.MAX_SAFE_INTEGER;
      const tb = calculateTotalTime(b?.prepTime, b?.waitTime) || Number.MAX_SAFE_INTEGER;
      return ta - tb || newestFirst(a, b);
    });
  }
  if (sort === LIBRARY_SORT.ALPHA) {
    return copy.sort((a, b) => String(a?.name || '').localeCompare(String(b?.name || ''), 'he'));
  }
  return copy.sort(newestFirst);
}

/**
 * Maps legacy `?view=...` deep links to the simplified 2-tab + source/drafts state.
 *
 * @param {string | null | undefined} rawView
 * @returns {{ tab: 'all' | 'to-try', source: 'all' | 'mine' | 'saved' | 'shared', onlyDrafts: boolean }}
 */
export function mapLegacyLibraryView(rawView) {
  switch (rawView) {
    case LIBRARY_VIEW.TO_TRY:
      return { tab: 'to-try', source: LIBRARY_SOURCE.ALL, onlyDrafts: false };
    case LIBRARY_VIEW.MINE:
      return { tab: 'all', source: LIBRARY_SOURCE.MINE, onlyDrafts: false };
    case LIBRARY_VIEW.SAVED:
      return { tab: 'all', source: LIBRARY_SOURCE.SAVED, onlyDrafts: false };
    case LIBRARY_VIEW.SHARED:
      return { tab: 'all', source: LIBRARY_SOURCE.SHARED, onlyDrafts: false };
    case LIBRARY_VIEW.DRAFTS:
      return { tab: 'all', source: LIBRARY_SOURCE.ALL, onlyDrafts: true };
    case LIBRARY_VIEW.ALL:
    default:
      return { tab: 'all', source: LIBRARY_SOURCE.ALL, onlyDrafts: false };
  }
}
