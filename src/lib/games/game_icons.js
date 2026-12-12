/**
 * Crisp, mature inline SVG icons for the Games Framework HUD, overlays, and hub tiles.
 * Replaces inconsistent platform emojis with unified editorial stroke/fill icons.
 */

const BASE_ATTRS =
  'xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';

export const GAME_UI_ICONS = Object.freeze({
  timer: `<svg ${BASE_ATTRS} class="game-ui-icon"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 1.5"/><path d="M9 2h6"/><path d="M12 2v3"/></svg>`,
  pause: `<svg ${BASE_ATTRS} class="game-ui-icon"><rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/></svg>`,
  play: `<svg ${BASE_ATTRS} class="game-ui-icon"><polygon points="6,4 20,12 6,20" fill="currentColor" stroke="none"/></svg>`,
  soundOn: `<svg ${BASE_ATTRS} class="game-ui-icon"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`,
  soundOff: `<svg ${BASE_ATTRS} class="game-ui-icon"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/></svg>`,
  trophy: `<svg ${BASE_ATTRS} class="game-ui-icon game-ui-icon--lg"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>`,
  gameover: `<svg ${BASE_ATTRS} class="game-ui-icon game-ui-icon--lg"><circle cx="12" cy="12" r="9"/><path d="M15 9l-6 6"/><path d="M9 9l6 6"/></svg>`,
  sparkle: `<svg ${BASE_ATTRS} class="game-ui-icon game-ui-icon--sm"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" fill="currentColor" stroke="none"/></svg>`,
  starFilled: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" class="game-ui-star is-filled" aria-hidden="true"><path d="M12 2.5l2.9 5.88 6.5.94-4.7 4.58 1.1 6.47L12 17.3l-5.8 3.07 1.1-6.47-4.7-4.58 6.5-.94L12 2.5z" fill="currentColor"/></svg>`,
  starEmpty: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" class="game-ui-star is-empty" aria-hidden="true"><path d="M12 2.5l2.9 5.88 6.5.94-4.7 4.58 1.1 6.47L12 17.3l-5.8 3.07 1.1-6.47-4.7-4.58 6.5-.94L12 2.5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>`,
});

export function renderStarsSvg(stars = 0) {
  const count = Math.max(0, Math.min(3, Math.floor(Number(stars) || 0)));
  let html = '';
  for (let i = 0; i < 3; i += 1) {
    html += i < count ? GAME_UI_ICONS.starFilled : GAME_UI_ICONS.starEmpty;
  }
  return html;
}
