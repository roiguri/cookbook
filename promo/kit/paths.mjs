// Shared locations for the film kit. Everything under .data, .assets, .cache, .render-public and out
// is generated or private and stays out of git.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PROMO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const REPO = path.resolve(PROMO, '..');
export const DATA = path.join(PROMO, '.data'); // read-only snapshot of published recipes + seed
export const ASSETS = path.join(PROMO, '.assets'); // private film inputs (family photos, music, AI fixtures)
export const CACHE = path.join(PROMO, '.cache'); // raw capture frames
export const OUT = path.join(PROMO, 'out'); // clips, sidecars, scene states, renders
export const RENDER_PUBLIC = path.join(PROMO, '.render-public'); // Remotion's public dir (generated)
export const FILMS = path.join(PROMO, 'films');
export const FFMPEG = path.join(PROMO, 'node_modules/@remotion/compositor-linux-x64-gnu/ffmpeg');
export const PORT = 5199;
export const BASE = `http://localhost:${PORT}`;

// films/<film>/scenes/<scene>.mjs → { film, scene }
export function sceneId(sceneFileUrl) {
  const file = fileURLToPath(sceneFileUrl);
  const scene = path.basename(file, '.mjs');
  const film = path.basename(path.dirname(path.dirname(file)));
  return { film, scene };
}
export const clipDir = (film) => path.join(OUT, film, 'clips');
