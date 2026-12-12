import AsyncStorage from '@react-native-async-storage/async-storage';
import type { GameKey } from './games-catalog';

export const GAME_PROGRESS_STORAGE_KEY = '@cookbook/game-progress/v1';

export type GameDifficulty = 'easy' | 'medium' | 'hard' | 'endless';

export interface GameTierProgress {
  cleared: boolean;
  perfect: boolean;
  bestTimeMs: number | null;
  bestScore: number | null;
  plays: number;
  wins: number;
}

export interface GameRecord {
  lastDifficulty: GameDifficulty;
  tiers: Record<GameDifficulty, GameTierProgress>;
}

export interface GameProgressSnapshot {
  version: number;
  muted: boolean;
  games: Partial<Record<GameKey, GameRecord>>;
}

export function createEmptyProgressSnapshot(): GameProgressSnapshot {
  return {
    version: 1,
    muted: false,
    games: {},
  };
}

export async function loadGameProgress(): Promise<GameProgressSnapshot> {
  try {
    const raw = await AsyncStorage.getItem(GAME_PROGRESS_STORAGE_KEY);
    if (!raw) return createEmptyProgressSnapshot();
    const parsed = JSON.parse(raw) as Partial<GameProgressSnapshot> | null;
    if (!parsed || typeof parsed !== 'object') return createEmptyProgressSnapshot();
    return {
      version: 1,
      muted: Boolean(parsed.muted),
      games: parsed.games && typeof parsed.games === 'object' ? parsed.games : {},
    };
  } catch {
    return createEmptyProgressSnapshot();
  }
}

export async function saveGameProgress(snapshot: GameProgressSnapshot): Promise<void> {
  try {
    await AsyncStorage.setItem(GAME_PROGRESS_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Non-fatal: keep gameplay uninterrupted if storage quota fails
  }
}

export function getStarsForGame(snapshot: GameProgressSnapshot, gameKey: GameKey): number {
  const tiers = snapshot.games?.[gameKey]?.tiers;
  if (!tiers) return 0;
  if (tiers.hard?.cleared) return 3;
  if (tiers.medium?.cleared) return 2;
  if (tiers.easy?.cleared) return 1;
  return 0;
}

export function getBestSummaryForGame(
  snapshot: GameProgressSnapshot,
  gameKey: GameKey,
): { bestTimeMs: number | null; bestScore: number | null; endlessScore: number | null } {
  const tiers = snapshot.games?.[gameKey]?.tiers;
  if (!tiers) return { bestTimeMs: null, bestScore: null, endlessScore: null };

  let bestTimeMs: number | null = null;
  let bestScore: number | null = null;
  for (const key of ['easy', 'medium', 'hard', 'endless'] as const) {
    const t = tiers[key];
    if (!t) continue;
    if (typeof t.bestTimeMs === 'number' && Number.isFinite(t.bestTimeMs)) {
      bestTimeMs = bestTimeMs === null ? t.bestTimeMs : Math.min(bestTimeMs, t.bestTimeMs);
    }
    if (typeof t.bestScore === 'number' && Number.isFinite(t.bestScore)) {
      bestScore = bestScore === null ? t.bestScore : Math.max(bestScore, t.bestScore);
    }
  }

  const endlessScore =
    typeof tiers.endless?.bestScore === 'number' && Number.isFinite(tiers.endless.bestScore)
      ? tiers.endless.bestScore
      : null;

  return { bestTimeMs, bestScore, endlessScore };
}
