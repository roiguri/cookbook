/**
 * Unified Game Progress & High-Score Store (Web + Mobile WebView).
 *
 * Persists per-game difficulty selection, star mastery (0..3), best clear times,
 * high scores (including Endless mode), flawless clears, and audio mute preference.
 *
 * Storage resolution:
 *  1. Explicit `adapter` passed to `createGameProgressStore()` (used in tests)
 *  2. Mobile WebView bridge (`window.__COOKBOOK_PROGRESS_BRIDGE__`) when running
 *     inside the offline React Native WebView host
 *  3. Browser `localStorage` (`cookbook.games.progress.v1`)
 *  4. In-memory fallback (private browsing / restricted environments)
 */

export const STORAGE_KEY = 'cookbook.games.progress.v1';
export const SCHEMA_VERSION = 1;

export const STANDARD_DIFFICULTIES = Object.freeze(['easy', 'medium', 'hard']);
export const DIFFICULTY_KEYS = Object.freeze(['easy', 'medium', 'hard', 'endless']);

export const DIFFICULTY_LABELS_HE = Object.freeze({
  easy: 'קל',
  medium: 'בינוני',
  hard: 'קשה',
  endless: 'אינסופי',
});

export function isValidDifficulty(value) {
  return typeof value === 'string' && DIFFICULTY_KEYS.includes(value);
}

function createEmptyTierRecord() {
  return {
    cleared: false,
    perfect: false,
    bestTimeMs: null,
    bestScore: null,
    plays: 0,
    wins: 0,
  };
}

function createEmptyGameRecord() {
  return {
    lastDifficulty: 'medium',
    tiers: {
      easy: createEmptyTierRecord(),
      medium: createEmptyTierRecord(),
      hard: createEmptyTierRecord(),
      endless: createEmptyTierRecord(),
    },
  };
}

function createEmptySnapshot() {
  return {
    version: SCHEMA_VERSION,
    muted: false,
    games: {},
  };
}

function sanitizePositiveNumber(val) {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0 ? val : null;
}

function sanitizeCount(val) {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0 ? Math.floor(val) : 0;
}

function normalizeTierRecord(raw) {
  const base = createEmptyTierRecord();
  if (!raw || typeof raw !== 'object') return base;
  return {
    cleared: Boolean(raw.cleared),
    perfect: Boolean(raw.perfect),
    bestTimeMs: sanitizePositiveNumber(raw.bestTimeMs),
    bestScore: sanitizePositiveNumber(raw.bestScore),
    plays: sanitizeCount(raw.plays),
    wins: sanitizeCount(raw.wins),
  };
}

function normalizeGameRecord(raw) {
  const base = createEmptyGameRecord();
  if (!raw || typeof raw !== 'object') return base;
  const tiersRaw = raw.tiers && typeof raw.tiers === 'object' ? raw.tiers : {};
  return {
    lastDifficulty: isValidDifficulty(raw.lastDifficulty) ? raw.lastDifficulty : 'medium',
    tiers: {
      easy: normalizeTierRecord(tiersRaw.easy),
      medium: normalizeTierRecord(tiersRaw.medium),
      hard: normalizeTierRecord(tiersRaw.hard),
      endless: normalizeTierRecord(tiersRaw.endless),
    },
  };
}

export function normalizeSnapshot(raw) {
  if (!raw || typeof raw !== 'object') return createEmptySnapshot();
  const games = {};
  if (raw.games && typeof raw.games === 'object') {
    for (const [key, value] of Object.entries(raw.games)) {
      if (typeof key === 'string' && key.length > 0) {
        games[key] = normalizeGameRecord(value);
      }
    }
  }
  return {
    version: SCHEMA_VERSION,
    muted: Boolean(raw.muted),
    games,
  };
}

function mergeTierRecords(localTier, incomingTier) {
  const a = normalizeTierRecord(localTier);
  const b = normalizeTierRecord(incomingTier);

  let bestTimeMs = a.bestTimeMs;
  if (b.bestTimeMs !== null) {
    bestTimeMs = bestTimeMs === null ? b.bestTimeMs : Math.min(bestTimeMs, b.bestTimeMs);
  }

  let bestScore = a.bestScore;
  if (b.bestScore !== null) {
    bestScore = bestScore === null ? b.bestScore : Math.max(bestScore, b.bestScore);
  }

  return {
    cleared: a.cleared || b.cleared,
    perfect: a.perfect || b.perfect,
    bestTimeMs,
    bestScore,
    plays: Math.max(a.plays, b.plays),
    wins: Math.max(a.wins, b.wins),
  };
}

export function computeStarsFromTiers(tiers) {
  if (!tiers || typeof tiers !== 'object') return 0;
  if (tiers.hard?.cleared) return 3;
  if (tiers.medium?.cleared) return 2;
  if (tiers.easy?.cleared) return 1;
  return 0;
}

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function createDefaultAdapter(storageKey = STORAGE_KEY) {
  return {
    load() {
      if (typeof window !== 'undefined' && window.__COOKBOOK_INITIAL_PROGRESS__) {
        return window.__COOKBOOK_INITIAL_PROGRESS__;
      }
      try {
        if (typeof localStorage !== 'undefined') {
          const raw = localStorage.getItem(storageKey);
          return raw ? JSON.parse(raw) : null;
        }
      } catch {
        // Ignore storage read errors (private mode / quota / security)
      }
      return null;
    },
    save(snapshot) {
      if (
        typeof window !== 'undefined' &&
        window.__COOKBOOK_PROGRESS_BRIDGE__ &&
        typeof window.__COOKBOOK_PROGRESS_BRIDGE__.save === 'function'
      ) {
        try {
          window.__COOKBOOK_PROGRESS_BRIDGE__.save(snapshot);
        } catch {
          // Ignore bridge errors
        }
      }
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(storageKey, JSON.stringify(snapshot));
        }
      } catch {
        // Ignore storage write errors
      }
    },
  };
}

export function createGameProgressStore({ storageKey = STORAGE_KEY, adapter } = {}) {
  const io = adapter || createDefaultAdapter(storageKey);
  let state = normalizeSnapshot(io.load());
  const listeners = new Set();

  function emit() {
    const snap = clone(state);
    for (const fn of listeners) {
      try {
        fn(snap);
      } catch {
        // Isolate subscriber errors
      }
    }
  }

  function persist() {
    const snap = clone(state);
    io.save(snap);
    emit();
  }

  function ensureGame(gameKey) {
    if (!state.games[gameKey]) {
      state.games[gameKey] = createEmptyGameRecord();
    }
    return state.games[gameKey];
  }

  return {
    getSnapshot() {
      return clone(state);
    },

    /**
     * Merge an externally loaded snapshot (e.g. from mobile AsyncStorage)
     * without clobbering better records earned during the current session.
     */
    hydrate(rawSnapshot) {
      const incoming = normalizeSnapshot(rawSnapshot);
      const mergedGames = {};
      const allKeys = new Set([...Object.keys(state.games), ...Object.keys(incoming.games)]);

      for (const key of allKeys) {
        const localGame = state.games[key];
        const incGame = incoming.games[key];
        if (!localGame) {
          mergedGames[key] = clone(incGame);
        } else if (!incGame) {
          mergedGames[key] = clone(localGame);
        } else {
          mergedGames[key] = {
            lastDifficulty: localGame.lastDifficulty || incGame.lastDifficulty || 'medium',
            tiers: {
              easy: mergeTierRecords(localGame.tiers.easy, incGame.tiers.easy),
              medium: mergeTierRecords(localGame.tiers.medium, incGame.tiers.medium),
              hard: mergeTierRecords(localGame.tiers.hard, incGame.tiers.hard),
              endless: mergeTierRecords(localGame.tiers.endless, incGame.tiers.endless),
            },
          };
        }
      }

      state = {
        version: SCHEMA_VERSION,
        muted: state.muted || incoming.muted,
        games: mergedGames,
      };
      emit();
      return clone(state);
    },

    getGameProgress(gameKey) {
      const record = state.games[gameKey] ? clone(state.games[gameKey]) : createEmptyGameRecord();
      const stars = computeStarsFromTiers(record.tiers);

      let bestTimeMs = null;
      let bestScore = null;
      for (const diff of DIFFICULTY_KEYS) {
        const t = record.tiers[diff];
        if (t.bestTimeMs !== null) {
          bestTimeMs = bestTimeMs === null ? t.bestTimeMs : Math.min(bestTimeMs, t.bestTimeMs);
        }
        if (t.bestScore !== null) {
          bestScore = bestScore === null ? t.bestScore : Math.max(bestScore, t.bestScore);
        }
      }

      return {
        ...record,
        stars,
        bestTimeMs,
        bestScore,
      };
    },

    getStars(gameKey) {
      const record = state.games[gameKey];
      return record ? computeStarsFromTiers(record.tiers) : 0;
    },

    getLastDifficulty(gameKey) {
      return state.games[gameKey]?.lastDifficulty || 'medium';
    },

    setLastDifficulty(gameKey, difficulty) {
      if (!gameKey || !isValidDifficulty(difficulty)) return;
      const game = ensureGame(gameKey);
      if (game.lastDifficulty === difficulty) return;
      game.lastDifficulty = difficulty;
      persist();
    },

    isMuted() {
      return Boolean(state.muted);
    },

    setMuted(muted) {
      const next = Boolean(muted);
      if (state.muted === next) return;
      state.muted = next;
      persist();
    },

    /**
     * Record a finished round (win or loss) and report whether any records were broken.
     *
     * @param {string} gameKey
     * @param {{ difficulty?: string, won?: boolean, elapsedMs?: number | null, score?: number | null, perfect?: boolean }} result
     */
    recordResult(gameKey, result = {}) {
      if (!gameKey) {
        throw new Error('recordResult requires a gameKey');
      }
      const difficulty = isValidDifficulty(result.difficulty) ? result.difficulty : 'medium';
      const won = Boolean(result.won);
      const perfect = Boolean(result.perfect) && won;
      const elapsedMs = sanitizePositiveNumber(result.elapsedMs);
      const score = sanitizePositiveNumber(result.score);

      const game = ensureGame(gameKey);
      const starsBefore = computeStarsFromTiers(game.tiers);
      const tier = game.tiers[difficulty];

      tier.plays += 1;
      game.lastDifficulty = difficulty;

      let isNewBestTime = false;
      let isNewBestScore = false;

      if (won) {
        tier.wins += 1;
        tier.cleared = true;
        if (perfect) tier.perfect = true;

        if (elapsedMs !== null && elapsedMs > 0) {
          if (tier.bestTimeMs === null || elapsedMs < tier.bestTimeMs) {
            tier.bestTimeMs = Math.round(elapsedMs);
            isNewBestTime = true;
          }
        }
      }

      // Score can set a personal best on wins OR on Endless mode runs (where game ends on loss)
      if (score !== null && (won || difficulty === 'endless')) {
        if (tier.bestScore === null || score > tier.bestScore) {
          tier.bestScore = score;
          isNewBestScore = true;
        }
      }

      const starsAfter = computeStarsFromTiers(game.tiers);
      const isNewStar = starsAfter > starsBefore;

      persist();

      return {
        difficulty,
        won,
        isNewBestTime,
        isNewBestScore,
        isNewStar,
        starsBefore,
        starsAfter,
        tier: clone(tier),
      };
    },

    subscribe(listener) {
      if (typeof listener !== 'function') return () => {};
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    reset() {
      state = createEmptySnapshot();
      persist();
    },
  };
}

export const gameProgressStore = createGameProgressStore();
