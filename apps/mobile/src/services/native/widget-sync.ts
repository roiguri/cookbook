import { Platform } from 'react-native';
import {
  calculateTotalTime,
  formatCookingTime,
  getLocalizedCategoryName,
} from '@cookbook/core/recipe-utils/recipe-data-utils';
import { getPrimaryImage } from '@cookbook/core/recipe-utils/recipe-image-utils';
import { RecipeService, type RecipeDoc } from '@/services/recipes/recipe-service';
import { RecipeImageService } from '@/services/recipes/recipe-image-service';
import { WidgetBridge, type WidgetRecipeSnapshot } from './widget-bridge';

let lastSyncMs = 0;
const SYNC_COOLDOWN_MS = 5 * 60 * 1000;

export async function syncDailyWidgetPool(initialRecipes?: RecipeDoc[]): Promise<void> {
  if (Platform.OS !== 'android') return;
  const now = Date.now();
  if (now - lastSyncMs < SYNC_COOLDOWN_MS) return;
  lastSyncMs = now;

  try {
    const allPublished =
      initialRecipes && initialRecipes.length >= 12
        ? initialRecipes
        : await RecipeService.listPublished();
    if (!allPublished.length) return;

    // Prefer recipes with real photos so the Daily Featured widget looks crisp
    const withPhotos = allPublished.filter((r) => Boolean(getPrimaryImage(r)));
    const source = (withPhotos.length > 0 ? withPhotos : allPublished).slice(0, 24);

    const snapshots: WidgetRecipeSnapshot[] = await Promise.all(
      source.map(async (r) => {
        const imageUrl = (await RecipeImageService.getPrimaryUrl(r, 'thumb').catch(() => '')) || '';
        const totalMins = calculateTotalTime(r.prepTime, r.waitTime);
        return {
          id: r.id,
          title: String(r.name || '').trim(),
          category: r.category ? getLocalizedCategoryName(r.category) : '',
          timeLabel: totalMins > 0 ? formatCookingTime(totalMins) : '',
          difficulty: String(r.difficulty || '').trim(),
          imageUrl: imageUrl || '',
        };
      }),
    );

    const valid = snapshots.filter((s) => s.id && s.title);
    if (valid.length > 0) {
      WidgetBridge.syncDailyPool(valid);
    }
  } catch {
    // Best-effort background sync
  }
}
