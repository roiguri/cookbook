import { isCuratedAvatarUrl } from './avatar-catalog.js';

/**
 * Whether an avatar URL is a full-bleed square avatar (either a curated clay
 * avatar under `/assets/avatars/<id>.jpg` or a custom uploaded avatar at
 * `user-avatars/{uid}.png`). Full-bleed avatars fill their circle edge-to-edge
 * without the old stock-SVG zoom.
 * @param {*} url
 * @returns {boolean}
 */
export const isBuiltAvatarUrl = (url) =>
  typeof url === 'string' && (url.includes('user-avatars%2F') || isCuratedAvatarUrl(url));
