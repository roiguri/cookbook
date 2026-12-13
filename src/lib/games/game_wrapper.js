import { CookingMemoryGame } from './memory_game.js';
import { BurgerStackerGame } from './burger_stacker.js';
import { PizzatronGame } from './pizzatron.js';
import { KnifeSkillsGame } from './knife_skills.js';
import { ChefSaysGame } from './chef_says.js';
import { PancakeFlipGame } from './pancake_flip.js';
import { GardenHarvestGame } from './garden_harvest.js';
import { LayerCakeGame } from './layer_cake.js';
import {
  DIFFICULTY_LABELS_HE,
  STANDARD_DIFFICULTIES,
  gameProgressStore,
  isValidDifficulty,
} from './game_progress.js';
import { playGameSound } from './game_audio.js';
import { GAME_UI_ICONS, renderStarsSvg } from './game_icons.js';
import { formatDurationMs, renderStarsText } from './game_start_overlay.js';
import '../utilities/rotate-prompt/rotate-prompt.js';
import wrapperCss from './game_wrapper.css?inline';
import memoryCss from './memory_game.css?inline';
import burgerCss from './burger_stacker.css?inline';
import pizzatronCss from './pizzatron.css?inline';
import knifeCss from './knife_skills.css?inline';

export const GAME_STYLES = `${wrapperCss}\n${memoryCss}\n${burgerCss}\n${pizzatronCss}\n${knifeCss}`;

const REGISTRY = [
  {
    key: 'memory',
    name: 'משחק זיכרון',
    icon: '🧠',
    tileImage: new URL('./assets/tiles/memory.png', import.meta.url).href,
    description: 'מצאו את הזוגות',
    GameClass: CookingMemoryGame,
    defaultConfig: { rows: 3 },
    difficulties: {
      easy: { difficulty: 'easy', rows: 2 },
      medium: { difficulty: 'medium', rows: 3 },
      hard: { difficulty: 'hard', rows: 4 },
      endless: { difficulty: 'endless', endless: true, rows: 2 },
    },
    successMessage: 'כל הכבוד! הזיכרון שלך חד!',
    loadingText: 'זה עשוי לקחת מספר שניות... הנה משחק קטן בינתיים!',
  },
  {
    key: 'burger',
    name: 'מגדל ההמבורגר',
    icon: '🍔',
    tileImage: new URL('./assets/tiles/burger.png', import.meta.url).href,
    description: 'תפסו את המרכיבים והרכיבו המבורגר',
    GameClass: BurgerStackerGame,
    defaultConfig: { targetHeight: 7 },
    difficulties: {
      easy: { difficulty: 'easy' },
      medium: { difficulty: 'medium' },
      hard: { difficulty: 'hard' },
      endless: { difficulty: 'endless', endless: true },
    },
    successMessage: 'כל הכבוד! ההמבורגר מוכן',
    loadingText: 'מכין את המטבח... תפוס את המרכיבים!',
    // Falling items want vertical real estate — recommend portrait on phones.
    preferredOrientation: 'portrait',
  },
  {
    key: 'pizza',
    name: 'הפיצריה',
    icon: '🍕',
    tileImage: new URL('./assets/tiles/pizza.png', import.meta.url).href,
    description: 'הרכיבו פיצות לפי ההזמנה',
    GameClass: PizzatronGame,
    defaultConfig: { ordersToWin: 10 },
    difficulties: {
      easy: { difficulty: 'easy', ordersToWin: 6, maxStrikes: 4 },
      medium: { difficulty: 'medium', ordersToWin: 10, maxStrikes: 3 },
      hard: { difficulty: 'hard', ordersToWin: 14, maxStrikes: 2 },
      endless: { difficulty: 'endless', endless: true, ordersToWin: 9999, maxStrikes: 3 },
    },
    successMessage: 'כל הכבוד! משלוחים הושלמו',
    loadingText: 'מחממים את התנור... תפסו הזמנות בינתיים!',
    // Excluded from GameWrapper.random() so it never shows as a filler
    // during async waits in other modals — it's an explicit-choice game
    // and only meant to be launched from /games.
    excludeFromRandom: true,
    // Horizontal conveyor belt — recommend landscape on phones.
    preferredOrientation: 'landscape',
  },
  {
    key: 'knife',
    name: 'אמנות הסכין',
    icon: '🔪',
    tileImage: new URL('./assets/tiles/knife.png', import.meta.url).href,
    description: 'חתכו את הפירות, היזהרו מהמכשולים',
    GameClass: KnifeSkillsGame,
    defaultConfig: { toSlice: 30, maxStrikes: 3 },
    difficulties: {
      easy: { difficulty: 'easy', toSlice: 20, maxStrikes: 4 },
      medium: { difficulty: 'medium', toSlice: 30, maxStrikes: 3 },
      hard: { difficulty: 'hard', toSlice: 45, maxStrikes: 2 },
      endless: { difficulty: 'endless', endless: true, toSlice: 99999, maxStrikes: 3 },
    },
    successMessage: 'כל הכבוד! חיתוך מושלם',
    loadingText: 'משחיזים את הסכינים... חכה רגע!',
    excludeFromRandom: true,
    // Fruits arc up from the bottom — recommend portrait on phones.
    preferredOrientation: 'portrait',
  },
  {
    key: 'chef-says',
    name: 'השף אומר',
    icon: '👨‍🍳',
    tileImage: new URL('./assets/tiles/chef_says.png', import.meta.url).href,
    description: 'זכרו את סדר המרכיבים',
    GameClass: ChefSaysGame,
    defaultConfig: { roundsToWin: 10 },
    difficulties: {
      easy: { difficulty: 'easy', roundsToWin: 6 },
      medium: { difficulty: 'medium', roundsToWin: 10 },
      hard: { difficulty: 'hard', roundsToWin: 12 },
      endless: { difficulty: 'endless', endless: true, roundsToWin: 9999 },
    },
    successMessage: 'כל הכבוד! זיכרון של שף',
    loadingText: 'השף מתכונן... חכה רגע!',
    excludeFromRandom: true,
    // No preferredOrientation: the square/compact board fits portrait and landscape.
  },
  {
    key: 'pancake',
    name: 'מחבת הפנקייקים',
    icon: '🥞',
    tileImage: new URL('./assets/tiles/pancake.png', import.meta.url).href,
    description: 'הפכו והגישו בדיוק בזמן',
    GameClass: PancakeFlipGame,
    defaultConfig: { toServe: 10, maxStrikes: 3 },
    difficulties: {
      easy: { difficulty: 'easy', toServe: 6, maxStrikes: 4 },
      medium: { difficulty: 'medium', toServe: 10, maxStrikes: 3 },
      hard: { difficulty: 'hard', toServe: 16, maxStrikes: 2 },
      endless: { difficulty: 'endless', endless: true, toServe: 9999, maxStrikes: 3 },
    },
    successMessage: 'כל הכבוד! ערימת פנקייקים מושלמת',
    loadingText: 'מחממים את המחבת... חכה רגע!',
    excludeFromRandom: true,
    preferredOrientation: 'portrait',
  },
  {
    key: 'garden',
    name: 'קציר בגינה',
    icon: '🥕',
    tileImage: new URL('./assets/tiles/garden.png', import.meta.url).href,
    description: 'קטפו ירקות, היזהרו מתולעים',
    GameClass: GardenHarvestGame,
    defaultConfig: { toHarvest: 22, maxStrikes: 3 },
    difficulties: {
      easy: { difficulty: 'easy', toHarvest: 15, maxStrikes: 4 },
      medium: { difficulty: 'medium', toHarvest: 22, maxStrikes: 3 },
      hard: { difficulty: 'hard', toHarvest: 32, maxStrikes: 2 },
      endless: { difficulty: 'endless', endless: true, toHarvest: 9999, maxStrikes: 3 },
    },
    successMessage: 'כל הכבוד! סל מלא ירקות',
    loadingText: 'משקים את הגינה... חכה רגע!',
    excludeFromRandom: true,
    preferredOrientation: 'portrait',
  },
  {
    key: 'cake',
    name: 'עוגת שכבות',
    icon: '🎂',
    tileImage: new URL('./assets/tiles/cake.png', import.meta.url).href,
    description: 'בנו עוגה גבוהה, שכבה אחר שכבה',
    GameClass: LayerCakeGame,
    defaultConfig: { toStack: 18 },
    difficulties: {
      easy: { difficulty: 'easy', toStack: 12 },
      medium: { difficulty: 'medium', toStack: 18 },
      hard: { difficulty: 'hard', toStack: 26 },
      endless: { difficulty: 'endless', endless: true, toStack: 9999 },
    },
    successMessage: 'כל הכבוד! עוגה מושלמת',
    loadingText: 'אופים שכבות... חכה רגע!',
    excludeFromRandom: true,
    preferredOrientation: 'portrait',
  },
];

function getRegistryEntry(key) {
  return REGISTRY.find((g) => g.key === key) || null;
}

export function getNextStandardDifficulty(entry, currentDifficulty) {
  if (!entry || !entry.difficulties) return null;
  const idx = STANDARD_DIFFICULTIES.indexOf(currentDifficulty);
  if (idx === -1 || idx >= STANDARD_DIFFICULTIES.length - 1) return null;
  const next = STANDARD_DIFFICULTIES[idx + 1];
  return entry.difficulties[next] ? next : null;
}

export class GameWrapper {
  static list() {
    return REGISTRY.map(({ key, name, icon, tileImage, description, difficulties }) => ({
      key,
      name,
      icon,
      tileImage: tileImage || null,
      description,
      difficulties: difficulties ? Object.keys(difficulties) : ['medium'],
      supportsEndless: Boolean(difficulties?.endless),
    }));
  }

  static create(key, container, overrides = {}) {
    const pick = getRegistryEntry(key);
    if (!pick) throw new Error(`Unknown game key: ${key}`);
    // Optional hook: per-game session-scoped state (e.g. "show intro once"
    // flags) is reset here so it re-applies on every fresh tile click but
    // NOT on wrapper.restart() (which destroys+inits the same wrapper).
    if (typeof pick.GameClass.resetSession === 'function') {
      pick.GameClass.resetSession();
    }

    const isFiller = Boolean(overrides.asyncReady);
    const available = pick.difficulties ? Object.keys(pick.difficulties) : ['medium'];
    const requestedDiff = overrides.difficulty;
    const savedDiff = !isFiller ? gameProgressStore.getLastDifficulty(pick.key) : 'medium';
    const difficulty =
      isValidDifficulty(requestedDiff) && available.includes(requestedDiff)
        ? requestedDiff
        : isValidDifficulty(savedDiff) && available.includes(savedDiff)
          ? savedDiff
          : 'medium';

    const tierPreset = pick.difficulties?.[difficulty] || {};

    return new GameWrapper(container, pick.GameClass, {
      ...pick.defaultConfig,
      ...tierPreset,
      ...overrides,
      gameKey: pick.key,
      difficulty,
      successMessage: pick.successMessage,
      loadingText: pick.loadingText,
      preferredOrientation: pick.preferredOrientation || null,
    });
  }

  static random(container, overrides = {}) {
    const pool = REGISTRY.filter((g) => !g.excludeFromRandom);
    const pick = pool[Math.floor(Math.random() * pool.length)];
    return GameWrapper.create(pick.key, container, overrides);
  }

  constructor(container, GameClass, config = {}) {
    this.container = container;
    this.GameClass = GameClass;
    this.config = config;
    this.gameKey = config.gameKey || null;
    this.difficulty = isValidDifficulty(config.difficulty) ? config.difficulty : 'medium';
    this.game = null;
    this.startTime = null;
    this.timerInterval = null;
    this.hasStarted = false;
    this._asyncReadyShown = false;
    this._userPaused = false;
    this._rotatePaused = false;
    this._baseOverrides = { ...config };
  }

  _buildDifficultyOptions() {
    if (!this.gameKey || this.config.asyncReady) return null;
    const entry = getRegistryEntry(this.gameKey);
    if (!entry || !entry.difficulties) return null;
    const progress = gameProgressStore.getGameProgress(this.gameKey);
    return Object.keys(entry.difficulties).map((key) => ({
      key,
      label: DIFFICULTY_LABELS_HE[key] || key,
      cleared: Boolean(progress.tiers[key]?.cleared),
    }));
  }

  setDifficulty(nextDifficulty, { restart = true } = {}) {
    if (!this.gameKey || !isValidDifficulty(nextDifficulty)) return;
    const entry = getRegistryEntry(this.gameKey);
    if (!entry || !entry.difficulties || !entry.difficulties[nextDifficulty]) return;

    this.difficulty = nextDifficulty;
    gameProgressStore.setLastDifficulty(this.gameKey, nextDifficulty);

    // Recompute config from registry default + new tier preset, preserving non-difficulty flags
    const preserved = {};
    for (const k of ['asyncReady', 'successMessage', 'loadingText', 'preferredOrientation']) {
      if (this._baseOverrides[k] !== undefined) preserved[k] = this._baseOverrides[k];
    }
    this.config = {
      ...entry.defaultConfig,
      ...entry.difficulties[nextDifficulty],
      ...preserved,
      gameKey: this.gameKey,
      difficulty: nextDifficulty,
    };

    const badge = this.container.querySelector('.game-hud-difficulty');
    if (badge) {
      badge.textContent = DIFFICULTY_LABELS_HE[nextDifficulty] || nextDifficulty;
    }

    if (restart) {
      this.restart();
    }
  }

  init() {
    this._userPaused = false;
    this._rotatePaused = false;
    this.renderWrapper();
    const gameContainer = this.container.querySelector('.game-content');
    const difficultyOptions = this._buildDifficultyOptions();
    const progress = this.gameKey ? gameProgressStore.getGameProgress(this.gameKey) : null;

    this.game = new this.GameClass(gameContainer, {
      ...this.config,
      difficulty: this.difficulty,
      difficultyOptions,
      progress,
      onDifficultyChange: (nextDiff) => this.setDifficulty(nextDiff, { restart: false }),
      playSound: (name) => playGameSound(name),
      onInteraction: () => this.startTimer(),
      onComplete: (stats) => this.onGameComplete(stats),
      onGameOver: (reason, stats) => this.onGameOver(reason, stats),
    });

    if (this._asyncReadyShown) this._applyAsyncReady();

    this._syncPauseButton();
    this.game.start();
    this._bindRotatePause();
  }

  // Games that implement pause()/resume() freeze while the rotate prompt
  // covers them (e.g. a landscape game on a portrait phone), so nothing burns
  // or falls behind the overlay. The wrapper timer freezes with them. Games
  // without the hooks behave as before.
  _bindRotatePause() {
    const prompt = this.container.querySelector('rotate-prompt');
    if (!prompt || typeof this.game.pause !== 'function') return;
    this._onRotatePromptChange = (e) => this._setRotatePaused(e.detail.active);
    prompt.addEventListener('rotate-prompt-change', this._onRotatePromptChange);
    this._rotatePromptEl = prompt;
    if (prompt.hasAttribute('active')) this._setRotatePaused(true);
  }

  _setRotatePaused(paused) {
    this._rotatePaused = Boolean(paused);
    this._applyEffectivePauseState();
  }

  toggleUserPause() {
    if (!this.game || typeof this.game.pause !== 'function') return;
    this._userPaused = !this._userPaused;
    playGameSound('tap');
    this._applyEffectivePauseState();
    this._syncPauseButton();
  }

  _applyEffectivePauseState() {
    if (!this.game) return;
    const shouldPause = this._rotatePaused || this._userPaused;
    if (shouldPause) {
      if (typeof this.game.pause === 'function') this.game.pause();
      this.pauseTimer();
    } else {
      if (typeof this.game.resume === 'function') this.game.resume();
      this.resumeTimer();
    }
  }

  _syncPauseButton() {
    const btn = this.container.querySelector('.game-hud-pause');
    if (!btn) return;
    const supported = Boolean(
      this.hasStarted && this.game && typeof this.game.pause === 'function',
    );
    btn.hidden = !supported;
    if (!supported) return;
    btn.innerHTML = this._userPaused ? GAME_UI_ICONS.play : GAME_UI_ICONS.pause;
    btn.dataset.state = this._userPaused ? 'paused' : 'running';
    btn.setAttribute('aria-pressed', String(this._userPaused));
    btn.setAttribute('aria-label', this._userPaused ? 'המשך משחק' : 'השהה משחק');
  }

  _syncMuteButton() {
    const btn = this.container.querySelector('.game-hud-mute');
    if (!btn) return;
    const muted = gameProgressStore.isMuted();
    btn.innerHTML = muted ? GAME_UI_ICONS.soundOff : GAME_UI_ICONS.soundOn;
    btn.dataset.muted = String(muted);
    btn.setAttribute('aria-pressed', String(muted));
    btn.setAttribute('aria-label', muted ? 'בטל השתקה' : 'השתק צלילים');
  }

  pauseTimer() {
    if (!this.timerInterval) return;
    this.stopTimer();
    this._pausedAt = Date.now();
  }

  resumeTimer() {
    if (!this._pausedAt) return;
    this.startTime += Date.now() - this._pausedAt;
    this._pausedAt = null;
    this.timerInterval = setInterval(() => {
      this.updateTimerDisplay(Date.now() - this.startTime);
    }, 1000);
  }

  renderWrapper() {
    const { asyncReady, loadingText } = this.config;
    const statusBlock = asyncReady
      ? `
        <div class="game-status">
          <div class="game-status-loading">
            <div class="game-loading-dots">
              <div class="game-loading-dot"></div>
              <div class="game-loading-dot"></div>
              <div class="game-loading-dot"></div>
            </div>
            <span class="game-loading-text"></span>
          </div>
          <div class="game-status-ready" hidden>
            <span class="game-ready-icon">✨</span>
            <span class="game-ready-text"></span>
            <button class="game-ready-btn"></button>
          </div>
        </div>
      `
      : '';

    const diffLabel =
      this.gameKey && !asyncReady ? DIFFICULTY_LABELS_HE[this.difficulty] || this.difficulty : '';

    // Match the game's preferred orientation to a rotate-prompt config.
    // Activated on phone-sized viewports only (modal also activates on
    // max-height: 500 to catch landscape phones).
    const rotateBlock = (() => {
      const pref = this.config.preferredOrientation;
      if (pref === 'landscape') {
        return `
          <rotate-prompt
            active-media="(orientation: portrait) and (max-width: 768px)"
            title-text="סובב את המסך לרוחב"
            body-text="המשחק עוצב למצב אופקי. סובב את המכשיר לרוחב כדי להמשיך."
          ></rotate-prompt>
        `;
      }
      if (pref === 'portrait') {
        return `
          <rotate-prompt
            active-media="(orientation: landscape) and (max-height: 500px)"
            title-text="סובב את המסך לאורך"
            body-text="המשחק עוצב למצב אנכי. סובב את המכשיר לאורך כדי להמשיך."
          ></rotate-prompt>
        `;
      }
      return '';
    })();

    this.container.innerHTML = `
      <div class="game-wrapper">
        ${statusBlock}
        <div class="game-header">
          <div class="game-hud">
            <div class="timer">${GAME_UI_ICONS.timer}<span id="game-timer">00:00</span></div>
            ${diffLabel ? `<span class="game-hud-difficulty" data-difficulty="${this.difficulty}">${diffLabel}</span>` : ''}
            <button type="button" class="game-hud-btn game-hud-pause" hidden aria-label="השהה משחק" aria-pressed="false">${GAME_UI_ICONS.pause}</button>
            <button type="button" class="game-hud-btn game-hud-mute" aria-label="השתק צלילים" aria-pressed="false">${GAME_UI_ICONS.soundOn}</button>
          </div>
        </div>
        <div class="game-content"></div>

        ${rotateBlock}

        <div class="game-overlay" style="display: none;">
          <div class="overlay-confetti" aria-hidden="true"></div>
          <div class="overlay-content">
            <div class="overlay-icon">${GAME_UI_ICONS.trophy}</div>
            <div class="overlay-new-best" hidden>${GAME_UI_ICONS.sparkle}<span>שיא חדש!</span></div>
            <h3 id="overlay-title"></h3>
            <div class="overlay-stars" hidden></div>
            <p id="overlay-msg"></p>
            <div class="overlay-metrics">
              <div class="final-time" style="display:none;">00:00</div>
              <div class="overlay-best-note" hidden></div>
            </div>
            <div class="overlay-difficulties" hidden></div>
            <div class="overlay-actions">
              <button type="button" class="overlay-btn">שחק שוב</button>
              <button type="button" class="overlay-btn overlay-next-btn" hidden>לרמה הבאה ←</button>
            </div>
          </div>
        </div>
      </div>
    `;

    if (asyncReady) {
      const loadingTextEl = this.container.querySelector('.game-loading-text');
      const readyTextEl = this.container.querySelector('.game-ready-text');
      const readyBtnEl = this.container.querySelector('.game-ready-btn');
      if (loadingTextEl) loadingTextEl.textContent = loadingText || '';
      if (readyTextEl) readyTextEl.textContent = asyncReady.text || '';
      if (readyBtnEl) {
        readyBtnEl.textContent = asyncReady.button || '';
        if (typeof asyncReady.onDismiss === 'function') {
          readyBtnEl.onclick = () => asyncReady.onDismiss();
        }
      }
    }

    const pauseBtn = this.container.querySelector('.game-hud-pause');
    if (pauseBtn) {
      pauseBtn.onclick = () => {
        playGameSound('tap');
        this.toggleUserPause();
      };
    }

    const muteBtn = this.container.querySelector('.game-hud-mute');
    if (muteBtn) {
      this._syncMuteButton();
      muteBtn.onclick = () => {
        gameProgressStore.setMuted(!gameProgressStore.isMuted());
        this._syncMuteButton();
        if (!gameProgressStore.isMuted()) {
          playGameSound('tap');
        }
      };
    }

    const btn = this.container.querySelector('.overlay-btn');
    if (btn) btn.onclick = () => this.restart();
  }

  markAsyncReady() {
    this._asyncReadyShown = true;
    this._applyAsyncReady();
  }

  _applyAsyncReady() {
    const loadingRow = this.container.querySelector('.game-status-loading');
    const readyRow = this.container.querySelector('.game-status-ready');
    if (loadingRow) loadingRow.hidden = true;
    if (readyRow) readyRow.hidden = false;
  }

  startTimer() {
    if (this.hasStarted) return;
    this.hasStarted = true;
    this.startTime = Date.now();
    this._syncPauseButton();

    this.timerInterval = setInterval(() => {
      const elapsed = Date.now() - this.startTime;
      this.updateTimerDisplay(elapsed);
    }, 1000);
  }

  updateTimerDisplay(ms) {
    const timeString = formatDurationMs(ms);
    const timerDisplay = this.container.querySelector('#game-timer');
    if (timerDisplay) timerDisplay.textContent = timeString;
    return timeString;
  }

  stopTimer() {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
  }

  onGameComplete(stats = {}) {
    this.stopTimer();
    this.hasStarted = false;
    this._syncPauseButton();

    const elapsed = this.startTime ? Math.max(0, Date.now() - this.startTime) : 0;
    const finalTimeString = this.updateTimerDisplay(elapsed);

    let record = null;
    if (this.gameKey) {
      record = gameProgressStore.recordResult(this.gameKey, {
        difficulty: this.difficulty,
        won: true,
        elapsedMs: elapsed > 0 ? elapsed : null,
        score: typeof stats?.score === 'number' ? stats.score : null,
        perfect: Boolean(stats?.perfect),
      });
    }

    const isNewBest = Boolean(record && (record.isNewBestTime || record.isNewBestScore));
    playGameSound(isNewBest ? 'newBest' : 'win');

    const entry = this.gameKey ? getRegistryEntry(this.gameKey) : null;
    const nextDifficulty =
      !this.config.asyncReady && entry ? getNextStandardDifficulty(entry, this.difficulty) : null;

    let bestNote = '';
    if (record?.tier?.bestTimeMs && !record.isNewBestTime) {
      bestNote = `השיא שלך: ${formatDurationMs(record.tier.bestTimeMs)}`;
    } else if (record?.tier?.bestScore !== null && record?.tier?.bestScore !== undefined) {
      bestNote = `שיא נקודות: ${record.tier.bestScore}`;
    }

    this.showOverlay({
      iconHtml: GAME_UI_ICONS.trophy,
      title: this.config.successMessage || 'כל הכבוד!',
      message: 'סיימת את המשחק בזמן:',
      time: finalTimeString,
      isSuccess: true,
      isNewBest,
      stars: record ? record.starsAfter : null,
      bestNote,
      nextDifficulty,
    });
  }

  onGameOver(reason, stats = {}) {
    this.stopTimer();
    this.hasStarted = false;
    this._syncPauseButton();

    const elapsed = this.startTime ? Math.max(0, Date.now() - this.startTime) : 0;
    const isEndless = this.difficulty === 'endless';
    const score = typeof stats?.score === 'number' ? stats.score : null;

    let record = null;
    if (this.gameKey) {
      record = gameProgressStore.recordResult(this.gameKey, {
        difficulty: this.difficulty,
        won: false,
        elapsedMs: elapsed > 0 ? elapsed : null,
        score,
      });
    }

    const isNewBest = Boolean(record?.isNewBestScore);
    playGameSound(isNewBest ? 'newBest' : 'gameover');

    let bestNote = '';
    if (isEndless && record?.tier?.bestScore !== null && record?.tier?.bestScore !== undefined) {
      bestNote = isNewBest
        ? `שיא אינסופי חדש: ${record.tier.bestScore}`
        : `השיא שלך באינסופי: ${record.tier.bestScore}`;
    }

    this.showOverlay({
      iconHtml: isEndless && isNewBest ? GAME_UI_ICONS.trophy : GAME_UI_ICONS.gameover,
      title: isEndless ? (isNewBest ? 'שיא אינסופי חדש!' : 'סיום ריצה אינסופית') : 'אוי לא!',
      message: reason || 'המשחק נגמר',
      time: isEndless && score !== null ? `${score} נק׳` : null,
      isSuccess: Boolean(isEndless && isNewBest),
      isNewBest,
      stars: record ? record.starsAfter : null,
      bestNote,
      nextDifficulty: null,
    });
  }

  showOverlay({
    icon,
    iconHtml,
    title,
    message,
    time,
    isSuccess,
    isNewBest = false,
    stars = null,
    bestNote = '',
    nextDifficulty = null,
  }) {
    const overlay = this.container.querySelector('.game-overlay');
    const content = this.container.querySelector('.overlay-content');

    const iconEl = this.container.querySelector('.overlay-icon');
    if (iconHtml) {
      iconEl.innerHTML = iconHtml;
    } else if (icon) {
      iconEl.textContent = icon;
    }
    this.container.querySelector('#overlay-title').textContent = title;
    this.container.querySelector('#overlay-msg').textContent = message;

    const newBestEl = this.container.querySelector('.overlay-new-best');
    if (newBestEl) newBestEl.hidden = !isNewBest;

    const starsEl = this.container.querySelector('.overlay-stars');
    if (starsEl) {
      if (typeof stars === 'number' && !this.config.asyncReady) {
        starsEl.hidden = false;
        starsEl.innerHTML = renderStarsSvg(stars);
        starsEl.setAttribute('aria-label', renderStarsText(stars));
        starsEl.dataset.stars = String(stars);
      } else {
        starsEl.hidden = true;
      }
    }

    const timeDisplay = this.container.querySelector('.final-time');
    if (time && (isSuccess || this.difficulty === 'endless')) {
      timeDisplay.textContent = time;
      timeDisplay.style.display = 'block';
    } else {
      timeDisplay.style.display = 'none';
    }

    const bestNoteEl = this.container.querySelector('.overlay-best-note');
    if (bestNoteEl) {
      bestNoteEl.textContent = bestNote || '';
      bestNoteEl.hidden = !bestNote;
    }

    const nextBtn = this.container.querySelector('.overlay-next-btn');
    if (nextBtn) {
      if (nextDifficulty) {
        nextBtn.hidden = false;
        nextBtn.textContent = `לרמה הבאה (${DIFFICULTY_LABELS_HE[nextDifficulty]}) ←`;
        nextBtn.onclick = () => this.setDifficulty(nextDifficulty, { restart: true });
      } else {
        nextBtn.hidden = true;
        nextBtn.onclick = null;
      }
    }

    const diffRow = this.container.querySelector('.overlay-difficulties');
    if (diffRow) {
      const options = this._buildDifficultyOptions();
      if (options && options.length > 0) {
        diffRow.hidden = false;
        diffRow.innerHTML = '';
        options.forEach((opt) => {
          const pill = document.createElement('button');
          pill.type = 'button';
          pill.className = 'overlay-diff-pill';
          if (opt.key === this.difficulty) pill.classList.add('is-active');
          pill.dataset.difficulty = opt.key;
          pill.textContent = opt.cleared ? `${opt.label} ✓` : opt.label;
          pill.onclick = () => {
            if (opt.key !== this.difficulty) {
              this.setDifficulty(opt.key, { restart: true });
            }
          };
          diffRow.appendChild(pill);
        });
      } else {
        diffRow.hidden = true;
      }
    }

    content.classList.remove('success-theme', 'failure-theme');
    content.classList.add(isSuccess ? 'success-theme' : 'failure-theme');

    const confettiEl = this.container.querySelector('.overlay-confetti');
    if (confettiEl) {
      confettiEl.innerHTML = '';
      if (isSuccess || isNewBest) {
        const palette = ['#eab308', '#6a994e', '#c94c3e', '#f59e0b', '#fde68a'];
        const count = 22;
        const pieces = [];
        for (let i = 0; i < count; i += 1) {
          const angle = ((i / count) * 360 + (i % 3) * 9) * (Math.PI / 180);
          const dist = 75 + (i % 5) * 26;
          const dx = Math.round(Math.cos(angle) * dist);
          const dy = Math.round(Math.sin(angle) * dist * 0.72 - 18);
          const rot = (i % 2 === 0 ? 1 : -1) * (120 + (i % 4) * 55);
          const delay = (i % 6) * 28;
          const color = palette[i % palette.length];
          const isDot = i % 3 === 0;
          pieces.push(
            `<span class="overlay-confetti-piece${isDot ? ' is-dot' : ''}" style="--dx:${dx}px;--dy:${dy}px;--rot:${rot}deg;--delay:${delay}ms;--c:${color};"></span>`,
          );
        }
        confettiEl.innerHTML = pieces.join('');
      }
    }

    if (overlay) {
      overlay.style.display = 'flex';
      setTimeout(() => overlay.classList.add('show'), 10);
    }
  }

  destroy() {
    this.stopTimer();
    this._pausedAt = null;
    this._userPaused = false;
    this._rotatePaused = false;
    if (this._rotatePromptEl) {
      this._rotatePromptEl.removeEventListener('rotate-prompt-change', this._onRotatePromptChange);
      this._rotatePromptEl = null;
    }
    if (this._mqlPortrait) {
      if (this._mqlPortrait.removeEventListener) {
        this._mqlPortrait.removeEventListener('change', this._onOrientationChange);
      } else if (this._mqlPortrait.removeListener) {
        this._mqlPortrait.removeListener(this._onOrientationChange);
      }
      this._mqlPortrait = null;
    }
    if (this.game && typeof this.game.destroy === 'function') {
      this.game.destroy();
    }
    this.container.innerHTML = '';
    this.hasStarted = false;
    this.game = null;
  }

  restart() {
    const overlay = this.container.querySelector('.game-overlay');
    if (overlay) {
      overlay.classList.remove('show');
      setTimeout(() => {
        overlay.style.display = 'none';
        this.destroy(); // Properly clean up
        this.init(); // Start fresh
      }, 300);
    } else {
      this.destroy();
      this.init();
    }
  }
}
