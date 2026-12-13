import styles from './game_start_overlay.css?inline';
import { playGameSound } from './game_audio.js';

// Shared "how to play" card shown before a round starts. Same look as the
// Knife Skills / Pizzatron start screens, factored out so every game opens
// consistently and shares the difficulty / star-mastery selector.
export const START_OVERLAY_STYLES = styles;

export function formatDurationMs(ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return '00:00';
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60)
    .toString()
    .padStart(2, '0');
  const seconds = (totalSeconds % 60).toString().padStart(2, '0');
  return `${minutes}:${seconds}`;
}

export function renderStarsText(stars = 0) {
  const count = Math.max(0, Math.min(3, Math.floor(Number(stars) || 0)));
  return '★'.repeat(count) + '☆'.repeat(3 - count);
}

/**
 * @param {HTMLElement} host - positioned element the overlay covers (inset: 0)
 * @param {{
 *   emoji: string,
 *   title: string,
 *   instructions: string,
 *   buttonLabel?: string,
 *   difficulties?: Array<{ key: string, label: string, cleared?: boolean }>,
 *   selectedDifficulty?: string,
 *   stars?: number,
 *   getBestLabel?: (difficultyKey: string) => string,
 *   onDifficultyChange?: (difficultyKey: string) => void,
 *   onStart: (selectedDifficulty?: string) => void
 * }} options
 * @returns {() => void} remove — takes the overlay down without starting
 */
export function showStartOverlay(
  host,
  {
    emoji,
    title,
    instructions,
    buttonLabel,
    difficulties,
    selectedDifficulty,
    stars,
    getBestLabel,
    onDifficultyChange,
    onStart,
  },
) {
  const overlay = document.createElement('div');
  overlay.className = 'game-start-overlay';
  overlay.innerHTML = `
    <div class="game-start-card">
      <div class="game-start-emoji" aria-hidden="true"></div>
      <h3 class="game-start-title"></h3>
      <div class="game-start-stars" hidden aria-label="כוכבים שנצברו"></div>
      <p class="game-start-instructions"></p>
      <div class="game-start-difficulties" role="radiogroup" aria-label="בחירת רמת קושי" hidden></div>
      <div class="game-start-best" hidden></div>
      <button class="game-start-btn" type="button"></button>
    </div>
  `;
  overlay.querySelector('.game-start-emoji').textContent = emoji;
  overlay.querySelector('.game-start-title').textContent = title;
  overlay.querySelector('.game-start-instructions').textContent = instructions;

  let activeDiff =
    selectedDifficulty || (Array.isArray(difficulties) && difficulties[0]?.key) || undefined;

  const starsEl = overlay.querySelector('.game-start-stars');
  if (typeof stars === 'number' && Array.isArray(difficulties) && difficulties.length > 0) {
    starsEl.hidden = false;
    starsEl.textContent = renderStarsText(stars);
    starsEl.dataset.stars = String(stars);
  }

  const bestEl = overlay.querySelector('.game-start-best');
  const updateBestLabel = () => {
    if (typeof getBestLabel !== 'function' || !activeDiff) {
      bestEl.hidden = true;
      return;
    }
    const text = getBestLabel(activeDiff);
    if (text) {
      bestEl.textContent = text;
      bestEl.hidden = false;
    } else {
      bestEl.hidden = true;
    }
  };

  const diffWrap = overlay.querySelector('.game-start-difficulties');
  if (Array.isArray(difficulties) && difficulties.length > 0) {
    diffWrap.hidden = false;
    difficulties.forEach((opt) => {
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = 'game-diff-pill';
      pill.dataset.difficulty = opt.key;
      pill.setAttribute('role', 'radio');
      const isSelected = opt.key === activeDiff;
      pill.setAttribute('aria-checked', String(isSelected));
      if (isSelected) pill.classList.add('is-active');
      if (opt.cleared) pill.classList.add('is-cleared');
      pill.textContent = opt.cleared ? `${opt.label} ✓` : opt.label;

      pill.addEventListener('click', () => {
        if (activeDiff === opt.key) return;
        activeDiff = opt.key;
        playGameSound('tap');
        diffWrap.querySelectorAll('.game-diff-pill').forEach((el) => {
          const active = el.dataset.difficulty === activeDiff;
          el.classList.toggle('is-active', active);
          el.setAttribute('aria-checked', String(active));
        });
        updateBestLabel();
        if (typeof onDifficultyChange === 'function') {
          onDifficultyChange(activeDiff);
        }
      });

      diffWrap.appendChild(pill);
    });
    updateBestLabel();
  }

  const btn = overlay.querySelector('.game-start-btn');
  btn.textContent = buttonLabel || 'התחל';

  const remove = () => overlay.remove();
  btn.addEventListener('click', () => {
    playGameSound('start');
    remove();
    onStart(activeDiff);
  });

  host.appendChild(overlay);
  return remove;
}
