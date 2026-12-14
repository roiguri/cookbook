// Helpers for scene scripts.
import fs from 'node:fs';
import path from 'node:path';
import { ASSETS, clipDir } from '../paths.mjs';

// Id of a recipe in a scene's saved end state (e.g. the one created during the film).
export function recipeIdByName(film, scene, name) {
  const st = JSON.parse(fs.readFileSync(path.join(clipDir(film), `${scene}.state.json`), 'utf8'));
  const store = JSON.parse(st.store);
  const hit = Object.entries(store.recipes).find(
    ([, r]) => r.name === name || r.name.includes(name),
  );
  if (!hit) throw new Error(`recipe not found in ${film}/${scene}: ${name}`);
  return hit[0];
}

// The recipe card with this title (pierces the cards' shadow DOM).
export const card = (page, name) =>
  page
    .locator('recipe-card')
    .filter({ has: page.locator('.recipe-link', { hasText: name }) })
    .first();

// A private film input from promo/.assets.
export const asset = (file) => path.join(ASSETS, file);
