import { jest } from '@jest/globals';
import {
  DIFFICULTY_KEYS,
  DIFFICULTY_LABELS_HE,
  SCHEMA_VERSION,
  STORAGE_KEY,
  computeStarsFromTiers,
  createGameProgressStore,
  normalizeSnapshot,
} from '../../../src/lib/games/game_progress.js';

function createMemoryAdapter(initial = null) {
  let saved = initial ? JSON.parse(JSON.stringify(initial)) : null;
  return {
    load: jest.fn(() => (saved ? JSON.parse(JSON.stringify(saved)) : null)),
    save: jest.fn((snap) => {
      saved = JSON.parse(JSON.stringify(snap));
    }),
    getSaved: () => saved,
  };
}

describe('GameProgressStore (Phase 2.1)', () => {
  beforeEach(() => {
    localStorage.clear();
    delete window.__COOKBOOK_PROGRESS_BRIDGE__;
    delete window.__COOKBOOK_INITIAL_PROGRESS__;
  });

  test('starts with clean normalized defaults', () => {
    const adapter = createMemoryAdapter();
    const store = createGameProgressStore({ adapter });

    expect(store.getSnapshot()).toEqual({
      version: SCHEMA_VERSION,
      muted: false,
      games: {},
    });
    expect(store.getStars('burger')).toBe(0);
    expect(store.getLastDifficulty('burger')).toBe('medium');
    expect(store.isMuted()).toBe(false);
    expect(DIFFICULTY_KEYS).toEqual(['easy', 'medium', 'hard', 'endless']);
    expect(DIFFICULTY_LABELS_HE.endless).toBe('אינסופי');
  });

  test('records wins, best times, stars, and flawless clears', () => {
    const adapter = createMemoryAdapter();
    const store = createGameProgressStore({ adapter });

    // Beat easy in 45s -> 1 star + new best time
    const r1 = store.recordResult('burger', {
      difficulty: 'easy',
      won: true,
      elapsedMs: 45000,
      perfect: false,
    });
    expect(r1.isNewBestTime).toBe(true);
    expect(r1.isNewStar).toBe(true);
    expect(r1.starsBefore).toBe(0);
    expect(r1.starsAfter).toBe(1);
    expect(store.getStars('burger')).toBe(1);

    // Slower easy clear does NOT overwrite bestTimeMs
    const r2 = store.recordResult('burger', {
      difficulty: 'easy',
      won: true,
      elapsedMs: 52000,
      perfect: true,
    });
    expect(r2.isNewBestTime).toBe(false);
    expect(r2.isNewStar).toBe(false);
    expect(r2.tier.bestTimeMs).toBe(45000);
    expect(r2.tier.perfect).toBe(true);
    expect(r2.tier.plays).toBe(2);
    expect(r2.tier.wins).toBe(2);

    // Faster easy clear updates bestTimeMs
    const r3 = store.recordResult('burger', {
      difficulty: 'easy',
      won: true,
      elapsedMs: 31200,
    });
    expect(r3.isNewBestTime).toBe(true);
    expect(r3.tier.bestTimeMs).toBe(31200);

    // Jumping straight to hard grants 3 stars
    const r4 = store.recordResult('burger', {
      difficulty: 'hard',
      won: true,
      elapsedMs: 60000,
    });
    expect(r4.isNewStar).toBe(true);
    expect(r4.starsBefore).toBe(1);
    expect(r4.starsAfter).toBe(3);
    expect(store.getStars('burger')).toBe(3);
  });

  test('tracks Endless mode high scores even when a run ends in game over', () => {
    const adapter = createMemoryAdapter();
    const store = createGameProgressStore({ adapter });

    const run1 = store.recordResult('knife', {
      difficulty: 'endless',
      won: false,
      score: 42,
      elapsedMs: 38000,
    });
    expect(run1.isNewBestScore).toBe(true);
    expect(run1.isNewBestTime).toBe(false);
    expect(run1.isNewStar).toBe(false);
    expect(run1.tier.bestScore).toBe(42);
    expect(run1.tier.cleared).toBe(false);

    // Lower score does not replace personal best
    const run2 = store.recordResult('knife', {
      difficulty: 'endless',
      won: false,
      score: 25,
    });
    expect(run2.isNewBestScore).toBe(false);
    expect(run2.tier.bestScore).toBe(42);

    // Higher score updates personal best
    const run3 = store.recordResult('knife', {
      difficulty: 'endless',
      won: false,
      score: 68,
    });
    expect(run3.isNewBestScore).toBe(true);
    expect(run3.tier.bestScore).toBe(68);
    expect(store.getGameProgress('knife').bestScore).toBe(68);
  });

  test('does not award best time or score on standard-tier loss', () => {
    const adapter = createMemoryAdapter();
    const store = createGameProgressStore({ adapter });

    const loss = store.recordResult('pizza', {
      difficulty: 'medium',
      won: false,
      elapsedMs: 12000,
      score: 5,
      perfect: true,
    });
    expect(loss.isNewBestTime).toBe(false);
    expect(loss.isNewBestScore).toBe(false);
    expect(loss.tier.cleared).toBe(false);
    expect(loss.tier.perfect).toBe(false);
    expect(loss.tier.plays).toBe(1);
    expect(loss.tier.wins).toBe(0);
  });

  test('hydrate merges external AsyncStorage snapshot without losing better local records', () => {
    const adapter = createMemoryAdapter();
    const store = createGameProgressStore({ adapter });

    store.recordResult('garden', { difficulty: 'medium', won: true, elapsedMs: 25000, score: 30 });

    store.hydrate({
      version: 1,
      muted: true,
      games: {
        garden: {
          lastDifficulty: 'easy',
          tiers: {
            easy: { cleared: true, bestTimeMs: 18000, bestScore: 20, plays: 2, wins: 2 },
            medium: { cleared: true, bestTimeMs: 35000, bestScore: 45, plays: 3, wins: 1 },
          },
        },
        cake: {
          lastDifficulty: 'hard',
          tiers: {
            hard: { cleared: true, bestTimeMs: 40000, bestScore: 20, plays: 1, wins: 1 },
          },
        },
      },
    });

    const garden = store.getGameProgress('garden');
    expect(garden.tiers.easy.cleared).toBe(true);
    expect(garden.tiers.medium.bestTimeMs).toBe(25000); // kept faster local time
    expect(garden.tiers.medium.bestScore).toBe(45); // took higher incoming score
    expect(store.getStars('cake')).toBe(3);
    expect(store.isMuted()).toBe(true);
  });

  test('persists to localStorage by default and forwards to mobile WebView bridge when present', () => {
    const bridgeSave = jest.fn();
    window.__COOKBOOK_PROGRESS_BRIDGE__ = { save: bridgeSave };

    const store = createGameProgressStore();
    store.setMuted(true);
    store.setLastDifficulty('pancake', 'hard');

    expect(bridgeSave).toHaveBeenCalledTimes(2);
    const rawLocal = JSON.parse(localStorage.getItem(STORAGE_KEY));
    expect(rawLocal.muted).toBe(true);
    expect(rawLocal.games.pancake.lastDifficulty).toBe('hard');
  });

  test('handles corrupted localStorage gracefully and notifies subscribers', () => {
    localStorage.setItem(STORAGE_KEY, '{not-valid-json');
    const store = createGameProgressStore();
    expect(store.getSnapshot().games).toEqual({});

    const listener = jest.fn();
    const unsub = store.subscribe(listener);
    store.setMuted(true);
    expect(listener).toHaveBeenCalledTimes(1);
    unsub();
    store.setMuted(false);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  test('normalizeSnapshot and computeStarsFromTiers sanitize invalid input', () => {
    expect(normalizeSnapshot(null)).toEqual({ version: 1, muted: false, games: {} });
    expect(computeStarsFromTiers(null)).toBe(0);
    expect(computeStarsFromTiers({ medium: { cleared: true } })).toBe(2);
  });
});
