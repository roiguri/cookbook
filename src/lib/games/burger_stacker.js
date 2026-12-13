import styles from './burger_stacker.css?inline';
import { START_OVERLAY_STYLES, formatDurationMs, showStartOverlay } from './game_start_overlay.js';

const EASY_TOPPINGS = ['cheese', 'lettuce', 'tomato'];
const MEDIUM_TOPPINGS = ['cheese', 'lettuce', 'tomato', 'pickles', 'onion'];
const HARD_TOPPINGS = ['cheese', 'lettuce', 'tomato', 'pickles', 'onion', 'fried-egg'];

const HEBREW_NAMES = {
  patty: 'קציצה',
  cheese: 'גבינה',
  lettuce: 'חסה',
  tomato: 'עגבנייה',
  onion: 'טבעות בצל',
  pickles: 'מלפפון חמוץ',
  'fried-egg': 'ביצת עין',
  'bun-top': 'לחמנייה עליונה',
  boot: 'נעל',
  fishbone: 'אדרת דג',
};

const DIFFICULTY_PRESETS = {
  easy: {
    speed: 2.5,
    spawnRate: 1180,
    maxStrikes: 2,
    hazardChance: 0.12,
    hazards: ['boot'],
    sway: false,
    endless: false,
  },
  medium: {
    speed: 3.1,
    spawnRate: 960,
    maxStrikes: 1,
    hazardChance: 0.16,
    hazards: ['boot', 'fishbone'],
    sway: false,
    endless: false,
  },
  hard: {
    speed: 3.8,
    spawnRate: 800,
    maxStrikes: 0,
    hazardChance: 0.22,
    hazards: ['boot', 'fishbone'],
    sway: true,
    endless: false,
  },
  endless: {
    speed: 3.0,
    spawnRate: 940,
    maxStrikes: 3,
    hazardChance: 0.18,
    hazards: ['boot', 'fishbone'],
    sway: true,
    endless: true,
  },
};

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function buildBurgerRecipe(difficulty = 'medium') {
  if (difficulty === 'easy') {
    return ['patty', ...shuffle(EASY_TOPPINGS), 'bun-top'];
  }
  if (difficulty === 'hard') {
    const toppings = shuffle(HARD_TOPPINGS);
    return [
      'patty',
      toppings[0],
      toppings[1],
      toppings[2],
      'patty',
      toppings[3],
      toppings[4],
      toppings[5],
      'bun-top',
    ];
  }
  if (difficulty === 'endless') {
    // Initial rolling queue for Sky-High Tower (no bun-top)
    const toppings = shuffle(HARD_TOPPINGS);
    return ['patty', toppings[0], toppings[1], toppings[2], 'patty', toppings[3]];
  }
  // medium: Double patty + 4 randomized toppings + bun-top (7 layers)
  const toppings = shuffle(MEDIUM_TOPPINGS).slice(0, 4);
  return ['patty', toppings[0], toppings[1], 'patty', toppings[2], toppings[3], 'bun-top'];
}

let burgerIntroShown = false;

export class BurgerStackerGame {
  static resetSession() {
    burgerIntroShown = false;
  }

  constructor(container, config = {}) {
    this.container = container;
    this.difficulty = config.difficulty || 'medium';
    const preset = DIFFICULTY_PRESETS[this.difficulty] || DIFFICULTY_PRESETS.medium;
    this.config = Object.assign(
      {
        onComplete: null,
        onGameOver: null,
        onInteraction: null,
        playSound: null,
      },
      preset,
      config,
    );

    this.targetIngredients = buildBurgerRecipe(this.difficulty);
    this.isEndless = Boolean(this.config.endless || this.difficulty === 'endless');

    this.isRunning = false;
    this.isPaused = false;
    this.items = [];
    this.stack = [];
    this.strikes = 0;
    this.endlessStep = this.targetIngredients.length;
    this.gameLoopId = null;
    this.spawnerId = null;
    this.catcherX = 50;
    this.catcherSpeed = 1.15;

    this.keys = { ArrowLeft: false, ArrowRight: false };

    this.isDragging = false;
    this.dragStartX = 0;
    this.dragStartPercent = 0;
    this._removeStartOverlay = null;

    this.boundHandleKey = this.handleKey.bind(this);
    this.boundHandleTouch = this.handleTouch.bind(this);
    this.boundHandleTouchStart = this.handleTouchStart.bind(this);
    this.boundHandleTouchEnd = this.handleTouchEnd.bind(this);
    this.boundHandlePointerDown = this.handlePointerDown.bind(this);
    this.boundHandlePointerMove = this.handlePointerMove.bind(this);
    this.boundHandlePointerUp = this.handlePointerUp.bind(this);
  }

  _applyDifficulty(nextDifficulty) {
    this.difficulty = nextDifficulty;
    const preset = DIFFICULTY_PRESETS[nextDifficulty] || DIFFICULTY_PRESETS.medium;
    Object.assign(this.config, preset, { difficulty: nextDifficulty });
    this.isEndless = Boolean(preset.endless || nextDifficulty === 'endless');
    this.targetIngredients = buildBurgerRecipe(nextDifficulty);
    this.endlessStep = this.targetIngredients.length;
    this._renderRecipeSidebar();
    this._renderStatusBar();
  }

  start() {
    this.stack = ['bun-bottom'];
    this.strikes = 0;
    this.render();
    this.setupInputs();

    const shouldSkipIntro =
      Boolean(this.config.asyncReady) || Boolean(this.config.skipIntro) || burgerIntroShown;

    if (shouldSkipIntro) {
      this._beginRound();
      return;
    }

    const tileUrl = new URL('./assets/tiles/burger.png', import.meta.url).href;
    const progress = this.config.progress || null;
    const instructions = this.isEndless
      ? 'תפסו את המרכיבים לפי התור ובנו את המגדל הגבוה ביותר! יש לכם 3 פסילות.'
      : 'גררו את הלחמנייה ותפסו את המרכיבים בסדר המתכון. היזהרו מנעל ומאדרת דג!';

    this._removeStartOverlay = showStartOverlay(this.gameArea, {
      emoji: '',
      title: 'מגדל ההמבורגר',
      instructions,
      difficulties: this.config.difficultyOptions || undefined,
      selectedDifficulty: this.difficulty,
      stars: progress ? progress.stars : undefined,
      getBestLabel: (diffKey) => {
        const tier = progress?.tiers?.[diffKey];
        if (!tier) return '';
        if (diffKey === 'endless' && typeof tier.bestScore === 'number') {
          return `השיא שלך: ${tier.bestScore} שכבות`;
        }
        if (typeof tier.bestTimeMs === 'number') {
          return `השיא שלך: ${formatDurationMs(tier.bestTimeMs)}`;
        }
        return '';
      },
      onDifficultyChange: (nextDiff) => {
        this._applyDifficulty(nextDiff);
        if (typeof this.config.onDifficultyChange === 'function') {
          this.config.onDifficultyChange(nextDiff);
        }
      },
      onStart: () => {
        this._removeStartOverlay = null;
        burgerIntroShown = true;
        this._beginRound();
      },
    });

    // Replace start card emoji slot with our crisp stacked-burger illustration
    const emojiEl = this.gameArea.querySelector('.game-start-emoji');
    if (emojiEl) {
      emojiEl.innerHTML = `<img class="burger-start-img" src="${tileUrl}" alt="" />`;
    }
  }

  _beginRound() {
    this.isRunning = true;
    this.isPaused = false;
    this._renderStatusBar();
    this._renderRecipeSidebar();
    this.startGameLoop();
    this.startSpawner();

    if (this.config.onInteraction) {
      this.config.onInteraction();
    }
  }

  pause() {
    if (!this.isRunning || this.isPaused) return;
    this.isPaused = true;
    if (this.gameLoopId) {
      cancelAnimationFrame(this.gameLoopId);
      this.gameLoopId = null;
    }
    if (this.spawnerId) {
      clearInterval(this.spawnerId);
      this.spawnerId = null;
    }
  }

  resume() {
    if (!this.isRunning || !this.isPaused) return;
    this.isPaused = false;
    this.startGameLoop();
    this.startSpawner(false);
  }

  render() {
    this.container.innerHTML = `
      <style>${START_OVERLAY_STYLES}\n${styles}</style>
      <div class="burger-game-container" id="game-area">
        <div class="burger-status-bar" id="burger-status-bar"></div>
        <div class="recipe-sidebar" id="recipe-sidebar"></div>
        <div class="catcher" id="catcher" style="left: 50%;">
           <div class="ingredient-art bun-bottom"></div>
        </div>
      </div>
    `;
    this.gameArea = this.container.querySelector('#game-area');
    this.catcher = this.container.querySelector('#catcher');
    this.sidebar = this.container.querySelector('#recipe-sidebar');
    this.statusBar = this.container.querySelector('#burger-status-bar');

    this._renderStatusBar();
    this._renderRecipeSidebar();
  }

  _renderStatusBar() {
    if (!this.statusBar) return;
    const caughtLayers = Math.max(0, this.stack.length - 1);
    const maxStrikes = Number(this.config.maxStrikes) || 0;
    const heartsLeft = Math.max(0, maxStrikes - this.strikes);

    const livesHtml =
      maxStrikes > 0
        ? `<span class="burger-hearts" aria-label="${heartsLeft} פסילות נותרו">${'♥'.repeat(heartsLeft)}${'♡'.repeat(this.strikes)}</span>`
        : '';

    const progressHtml = this.isEndless
      ? `<span class="burger-height-pill" data-height="${caughtLayers}">מגדל: <strong>${caughtLayers}</strong></span>`
      : `<span class="burger-height-pill">${caughtLayers} / ${this.targetIngredients.length}</span>`;

    this.statusBar.innerHTML = `${progressHtml}${livesHtml}`;
  }

  _renderRecipeSidebar() {
    if (!this.sidebar) return;
    this.sidebar.innerHTML = '';

    const caughtCount = Math.max(0, this.stack.length - 1);
    if (this.isEndless) {
      // Rolling window of next 5 ingredients (bottom = next needed)
      const windowSlice = this.targetIngredients.slice(caughtCount, caughtCount + 5);
      windowSlice.forEach((type, idx) => {
        const icon = document.createElement('div');
        icon.className = `recipe-item icon-${type}${idx === 0 ? ' is-next' : ''}`;
        icon.dataset.type = type;
        this.sidebar.appendChild(icon);
      });
      return;
    }

    this.targetIngredients.forEach((type, idx) => {
      const icon = document.createElement('div');
      const isCaught = idx < caughtCount;
      const isNext = idx === caughtCount;
      icon.className = `recipe-item icon-${type}${isCaught ? ' caught' : ''}${isNext ? ' is-next' : ''}`;
      icon.dataset.type = type;
      this.sidebar.appendChild(icon);
    });
  }

  setupInputs() {
    window.addEventListener('keydown', this.boundHandleKey);
    window.addEventListener('keyup', this.boundHandleKey);

    this.gameArea.addEventListener('touchstart', this.boundHandleTouchStart, { passive: false });
    this.gameArea.addEventListener('touchmove', this.boundHandleTouch, { passive: false });
    this.gameArea.addEventListener('touchend', this.boundHandleTouchEnd);

    this.gameArea.addEventListener('mousedown', this.boundHandlePointerDown);
    window.addEventListener('mousemove', this.boundHandlePointerMove);
    window.addEventListener('mouseup', this.boundHandlePointerUp);
  }

  handleKey(e) {
    if (e.repeat) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      this.keys[e.key] = e.type === 'keydown';
    }
  }

  handleTouchStart(e) {
    if (!this.isRunning || this.isPaused) return;
    if (e.cancelable) e.preventDefault();
    const touch = e.touches[0];
    this.isDragging = true;
    this.dragStartX = touch.clientX;
    this.dragStartPercent = this.catcherX;
  }

  handleTouch(e) {
    if (!this.isDragging || !this.isRunning || this.isPaused) return;
    if (e.cancelable) e.preventDefault();
    this._moveCatcherByClientX(e.touches[0].clientX);
  }

  handleTouchEnd() {
    this.isDragging = false;
  }

  handlePointerDown(e) {
    if (!this.isRunning || this.isPaused || e.button !== 0) return;
    this.isDragging = true;
    this.dragStartX = e.clientX;
    this.dragStartPercent = this.catcherX;
  }

  handlePointerMove(e) {
    if (!this.isDragging || !this.isRunning || this.isPaused) return;
    this._moveCatcherByClientX(e.clientX);
  }

  handlePointerUp() {
    this.isDragging = false;
  }

  _moveCatcherByClientX(clientX) {
    const rect = this.gameArea.getBoundingClientRect();
    if (!rect.width) return;
    const deltaX = clientX - this.dragStartX;
    const deltaPercent = (deltaX / rect.width) * 100;
    this.catcherX = Math.max(10, Math.min(90, this.dragStartPercent + deltaPercent));
    this.catcher.style.left = `${this.catcherX}%`;
  }

  startGameLoop() {
    let lastTime = performance.now();
    const loop = (now) => {
      if (!this.isRunning || this.isPaused) return;
      const dt = Math.min(32, Math.max(0, now - lastTime)) / 16.67;
      lastTime = now;
      this.update(dt || 1);
      this.gameLoopId = requestAnimationFrame(loop);
    };
    this.gameLoopId = requestAnimationFrame(loop);
  }

  getHeightRatio() {
    return Math.max(1, (this.gameArea?.clientHeight || 400) / 400);
  }

  startSpawner(spawnImmediately = true) {
    const heightRatio = this.getHeightRatio();
    const effectiveSpawnRate = Math.max(
      560,
      Math.round((this.config.spawnRate || 950) / Math.sqrt(heightRatio)),
    );
    if (spawnImmediately) {
      this.spawnItem();
    }
    this.spawnerId = setInterval(() => {
      if (!this.isRunning || this.isPaused) return;
      this.spawnItem();
    }, effectiveSpawnRate);
  }

  _appendEndlessIngredient() {
    // Patty every 4th layer, randomized gourmet toppings in between
    const next =
      this.endlessStep % 4 === 0
        ? 'patty'
        : HARD_TOPPINGS[Math.floor(Math.random() * HARD_TOPPINGS.length)];
    this.targetIngredients.push(next);
    this.endlessStep += 1;
  }

  spawnItem() {
    const nextIndex = this.stack.length - 1;
    if (this.isEndless) {
      while (this.targetIngredients.length < nextIndex + 6) {
        this._appendEndlessIngredient();
      }
    }
    const nextNeeded = this.targetIngredients[nextIndex];
    const hazardChance = this.config.hazardChance ?? 0.15;
    const hazards = Array.isArray(this.config.hazards) ? this.config.hazards : ['boot'];

    const rand = Math.random();
    let type;
    let isHazard = false;

    if (rand < hazardChance) {
      isHazard = true;
      type = hazards[Math.floor(Math.random() * hazards.length)];
    } else if (nextNeeded && rand < hazardChance + 0.58) {
      type = nextNeeded;
    } else {
      const pool =
        this.difficulty === 'easy'
          ? ['patty', ...EASY_TOPPINGS, 'bun-top']
          : this.difficulty === 'medium'
            ? ['patty', ...MEDIUM_TOPPINGS, 'bun-top']
            : ['patty', ...HARD_TOPPINGS, ...(this.isEndless ? [] : ['bun-top'])];
      const distractions = pool.filter((o) => o !== nextNeeded);
      type = distractions[Math.floor(Math.random() * distractions.length)];
    }

    const item = document.createElement('div');
    item.className = 'falling-item';

    if (isHazard) {
      item.innerHTML = `<div class="bad-item hazard-${type}"></div>`;
      item.dataset.type = type;
      item.dataset.hazard = 'true';
    } else {
      item.innerHTML = `<div class="ingredient-art ${type}"></div>`;
      item.dataset.type = type;
    }

    const baseX = 12 + Math.random() * 76;
    item.style.left = `${baseX}%`;
    item.style.top = '-60px';

    const heightRatio = this.getHeightRatio();
    const endlessBoost = this.isEndless ? Math.min(2.2, (this.stack.length - 1) * 0.08) : 0;
    const baseSpeed = (this.config.speed || 3) + endlessBoost;

    this.gameArea.appendChild(item);
    this.items.push({
      element: item,
      y: -60,
      baseX,
      phase: Math.random() * Math.PI * 2,
      swayAmp:
        this.config.sway && !isHazard && type === 'lettuce' ? 4.5 : this.config.sway ? 2.2 : 0,
      speed: (baseSpeed * 0.85 + Math.random() * 1.4) * heightRatio,
      type,
      isHazard,
    });
  }

  update(dt = 1) {
    if (this.keys.ArrowLeft) this.catcherX = Math.max(10, this.catcherX - this.catcherSpeed * dt);
    if (this.keys.ArrowRight) this.catcherX = Math.min(90, this.catcherX + this.catcherSpeed * dt);
    this.catcher.style.left = `${this.catcherX}%`;

    const catcherRect = this.catcher.getBoundingClientRect();
    const despawnY = (this.gameArea?.clientHeight || 600) + 60;
    const removeIndices = [];

    this.items.forEach((item, index) => {
      item.y += item.speed * dt;
      item.element.style.top = `${item.y}px`;

      if (item.swayAmp > 0) {
        item.phase += 0.05 * dt;
        const x = Math.max(8, Math.min(92, item.baseX + Math.sin(item.phase) * item.swayAmp));
        item.element.style.left = `${x}%`;
      }

      const itemRect = item.element.getBoundingClientRect();
      const horizontalHit =
        itemRect.right > catcherRect.left + 10 && itemRect.left < catcherRect.right - 10;
      const verticalHit =
        itemRect.bottom >= catcherRect.top && itemRect.bottom <= catcherRect.top + 38;

      if (horizontalHit && verticalHit) {
        this.handleCatch(item);
        removeIndices.push(index);
      } else if (item.y > despawnY) {
        item.element.remove();
        removeIndices.push(index);
      }
    });

    for (let i = removeIndices.length - 1; i >= 0; i -= 1) {
      this.items.splice(removeIndices[i], 1);
    }
  }

  handleCatch(item) {
    item.element.remove();
    const { type, isHazard } = item;

    if (isHazard) {
      if (this.isEndless) {
        this._takeStrike(`פגעת ב${this.getHebrewName(type)}!`);
      } else {
        this.gameOver(`אוי לא! תפסת ${this.getHebrewName(type)}!`);
      }
      return;
    }

    const nextIndex = this.stack.length - 1;
    const expected = this.targetIngredients[nextIndex];

    if (type !== expected) {
      const reason = `סדר לא נכון! היית צריך לתפוס ${this.getHebrewName(expected)}`;
      this._takeStrike(reason);
      return;
    }

    this.addIngredientToStack(type);

    if (!this.isEndless && this.stack.length - 1 >= this.targetIngredients.length) {
      if (typeof this.config.playSound === 'function') this.config.playSound('ding');
      this.gameWin();
    } else if (typeof this.config.playSound === 'function') {
      this.config.playSound('pop');
    }
  }

  _takeStrike(reason) {
    const maxStrikes = Number(this.config.maxStrikes) || 0;
    this.strikes += 1;
    this._renderStatusBar();

    if (this.strikes > maxStrikes) {
      this.gameOver(reason);
      return;
    }

    if (typeof this.config.playSound === 'function') {
      this.config.playSound('error');
    }
    this.catcher.classList.remove('burger-wobble');
    // Force reflow so rapid consecutive strikes re-trigger shake
    void this.catcher.offsetWidth;
    this.catcher.classList.add('burger-wobble');
  }

  getHebrewName(type) {
    return HEBREW_NAMES[type] || type;
  }

  addIngredientToStack(type) {
    this.stack.push(type);

    const el = document.createElement('div');
    el.className = `ingredient-art ${type}`;
    el.style.zIndex = String(this.stack.length);
    this.catcher.appendChild(el);

    // Endless Sky-High Tower: smoothly scroll the tower downward once it exceeds 6 layers
    if (this.isEndless && this.stack.length > 7) {
      const shiftPx = (this.stack.length - 7) * 14;
      this.catcher.style.transform = `translate(-50%, ${shiftPx}px)`;
    }

    this._renderStatusBar();
    this._renderRecipeSidebar();
  }

  gameWin() {
    this.stop();
    if (this.config.onComplete) {
      this.config.onComplete({
        score: this.stack.length - 1,
        perfect: this.strikes === 0,
      });
    }
  }

  gameOver(reason) {
    this.stop();
    if (this.config.onGameOver) {
      this.config.onGameOver(reason, {
        score: Math.max(0, this.stack.length - 1),
      });
    }
  }

  stop() {
    this.isRunning = false;
    this.isPaused = false;
    if (this.gameLoopId) {
      cancelAnimationFrame(this.gameLoopId);
      this.gameLoopId = null;
    }
    if (this.spawnerId) {
      clearInterval(this.spawnerId);
      this.spawnerId = null;
    }
    if (this._removeStartOverlay) {
      this._removeStartOverlay();
      this._removeStartOverlay = null;
    }
    window.removeEventListener('keydown', this.boundHandleKey);
    window.removeEventListener('keyup', this.boundHandleKey);
    window.removeEventListener('mousemove', this.boundHandlePointerMove);
    window.removeEventListener('mouseup', this.boundHandlePointerUp);
    if (this.gameArea) {
      this.gameArea.removeEventListener('touchstart', this.boundHandleTouchStart);
      this.gameArea.removeEventListener('touchmove', this.boundHandleTouch);
      this.gameArea.removeEventListener('touchend', this.boundHandleTouchEnd);
      this.gameArea.removeEventListener('mousedown', this.boundHandlePointerDown);
    }
  }

  destroy() {
    this.stop();
    this.container.innerHTML = '';
  }
}
