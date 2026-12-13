import styles from './pizzatron.css?inline';
import { START_OVERLAY_STYLES, formatDurationMs, showStartOverlay } from './game_start_overlay.js';

// Order matters: easy uses first 4, medium uses first 5, hard & endless unlock all 6.
const TOPPING_POOL = ['tomato', 'basil', 'mushroom', 'olive', 'pepper', 'sausage'];

const DIFFICULTY_PRESETS = {
  easy: {
    ordersToWin: 6,
    maxStrikes: 4,
    activeIngredients: 4,
    baseSpeedPxPerFrame: 0.52,
    rampPerSpawn: 0.055,
    maxRampSpawns: 8,
    baseIntervalMs: 6400,
    decreasePerSpawnMs: 220,
    minIntervalMs: 3900,
    baseTypes: 1,
    rampPerSpawns: 3,
    typesCap: 2,
    endless: false,
  },
  medium: {
    ordersToWin: 10,
    maxStrikes: 3,
    activeIngredients: 5,
    baseSpeedPxPerFrame: 0.65,
    rampPerSpawn: 0.065,
    maxRampSpawns: 12,
    baseIntervalMs: 5800,
    decreasePerSpawnMs: 250,
    minIntervalMs: 3300,
    baseTypes: 2,
    rampPerSpawns: 4,
    typesCap: 3,
    endless: false,
  },
  hard: {
    ordersToWin: 14,
    maxStrikes: 2,
    activeIngredients: 6,
    baseSpeedPxPerFrame: 0.82,
    rampPerSpawn: 0.075,
    maxRampSpawns: 16,
    baseIntervalMs: 5000,
    decreasePerSpawnMs: 240,
    minIntervalMs: 2600,
    baseTypes: 2,
    rampPerSpawns: 3,
    typesCap: 4,
    endless: false,
  },
  endless: {
    ordersToWin: 9999,
    maxStrikes: 3,
    activeIngredients: 6,
    baseSpeedPxPerFrame: 0.68,
    rampPerSpawn: 0.055,
    maxRampSpawns: 35,
    baseIntervalMs: 5500,
    decreasePerSpawnMs: 180,
    minIntervalMs: 2100,
    baseTypes: 2,
    rampPerSpawns: 4,
    typesCap: 4,
    endless: true,
  },
};

const TUNING = {
  pizza: { sizePx: 110, holdMsOnArrival: 850, fadeOutMs: 220 },
  order: {
    perTypeMin: 1,
    perTypeRange: 2,
  },
  topping: {
    sizePx: 22,
    spiralScale: 9,
    rotationJitterDeg: 30,
  },
};

const GOLDEN_ANGLE = (137.5 * Math.PI) / 180;

let pizzatronIntroPending = true;

function shuffleInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export class PizzatronGame {
  static resetSession() {
    pizzatronIntroPending = true;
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

    this.isEndless = Boolean(this.config.endless || this.difficulty === 'endless');

    this.state = {
      ordersCompleted: 0,
      ordersToWin: this.config.ordersToWin,
      strikes: 0,
      belt: [],
      spawnCounter: 0,
    };

    this.isRunning = false;
    this.isPaused = false;
    this.beltEl = null;
    this.beltTrackEl = null;
    this.beltOffset = 0;
    this.beltTileWidth = 0;
    this.gameLoopId = null;
    this.spawnerId = null;
    this.pizzaIdCounter = 0;
    this.pizzaArrivalX = 0;
    this.drag = null;
    this.firstInteractionFired = false;
    this._removeStartOverlay = null;

    this._onTrayPointerDown = this.onTrayPointerDown.bind(this);
    this._onDragMove = this.onDragMove.bind(this);
    this._onDragEnd = this.onDragEnd.bind(this);
  }

  getActiveToppings() {
    const count = Math.max(1, Math.min(TOPPING_POOL.length, this.config.activeIngredients || 5));
    return TOPPING_POOL.slice(0, count);
  }

  _applyDifficulty(nextDifficulty) {
    this.difficulty = nextDifficulty;
    const preset = DIFFICULTY_PRESETS[nextDifficulty] || DIFFICULTY_PRESETS.medium;
    Object.assign(this.config, preset, { difficulty: nextDifficulty });
    this.isEndless = Boolean(preset.endless || nextDifficulty === 'endless');
    this.state.ordersToWin = this.config.ordersToWin;
    this.renderTray();
    this._renderHud();
  }

  start() {
    this.isRunning = false;
    this.isPaused = false;
    this.render();
    this.beltEl = this.container.querySelector('#pizzatron-belt');
    this.beltTrackEl = this.container.querySelector('.pizzatron-belt-track');
    this.boxEl = this.container.querySelector('.pizzatron-box');
    this.trayEl = this.container.querySelector('#pizzatron-tray');
    this.renderTray();
    this._renderHud();
    this.beltTileWidth = this.readBeltTileWidth();
    this.pizzaArrivalX = this.computeArrivalX();
    this._onResize = () => {
      this.pizzaArrivalX = this.computeArrivalX();
    };
    window.addEventListener('resize', this._onResize);
    this.trayEl.addEventListener('pointerdown', this._onTrayPointerDown);

    const shouldSkipIntro = Boolean(this.config.skipIntro) || !pizzatronIntroPending;
    if (!shouldSkipIntro) {
      pizzatronIntroPending = false;
      this.showStartOverlay();
    } else {
      this.beginPlay();
    }
  }

  showStartOverlay() {
    const gameEl = this.container.querySelector('.pizzatron-game');
    if (!gameEl) return;

    const tileUrl = new URL('./assets/tiles/pizza.png', import.meta.url).href;
    const progress = this.config.progress || null;
    const instructions = this.isEndless
      ? 'גררו מרכיבים מהסלסלות לפיצות על המסוע — המסוע מאיץ ככל שמתקדמים! 3 פסילות.'
      : 'גררו את המרכיבים מהסלסלות לפיצות לפי ההזמנה. המסוע מאיץ עם כל פיצה!';

    this._removeStartOverlay = showStartOverlay(gameEl, {
      emoji: '',
      title: 'הפיצריה',
      instructions,
      difficulties: this.config.difficultyOptions || undefined,
      selectedDifficulty: this.difficulty,
      stars: progress ? progress.stars : undefined,
      getBestLabel: (diffKey) => {
        const tier = progress?.tiers?.[diffKey];
        if (!tier) return '';
        if (diffKey === 'endless' && typeof tier.bestScore === 'number') {
          return `השיא שלך: ${tier.bestScore} פיצות`;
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
        this.beginPlay();
      },
    });

    const emojiEl = gameEl.querySelector('.game-start-emoji');
    if (emojiEl) {
      emojiEl.innerHTML = `<img class="pizzatron-start-img" src="${tileUrl}" alt="" />`;
    }
  }

  beginPlay() {
    if (this._removeStartOverlay) {
      this._removeStartOverlay();
      this._removeStartOverlay = null;
    }
    if (this.isRunning) return;
    this.pizzaArrivalX = this.computeArrivalX();
    this.isRunning = true;
    this.isPaused = false;
    this._renderHud();

    if (!this.firstInteractionFired && this.config.onInteraction) {
      this.firstInteractionFired = true;
      this.config.onInteraction();
    }
    this.startGameLoop();
    this.startSpawner();
    this.spawnPizza();
  }

  pause() {
    if (!this.isRunning || this.isPaused) return;
    this.isPaused = true;
    if (this.gameLoopId) {
      cancelAnimationFrame(this.gameLoopId);
      this.gameLoopId = null;
    }
    if (this.spawnerId) {
      clearTimeout(this.spawnerId);
      this.spawnerId = null;
    }
    this._cancelDrag();
  }

  resume() {
    if (!this.isRunning || !this.isPaused) return;
    this.isPaused = false;
    this.startGameLoop();
    this.startSpawner();
  }

  _cancelDrag() {
    if (!this.drag) return;
    const { ghost, pointerId, originEl } = this.drag;
    ghost.remove();
    try {
      originEl.releasePointerCapture(pointerId);
    } catch {
      /* already released */
    }
    originEl.removeEventListener('pointermove', this._onDragMove);
    originEl.removeEventListener('pointerup', this._onDragEnd);
    originEl.removeEventListener('pointercancel', this._onDragEnd);
    this.drag = null;
  }

  renderTray() {
    if (!this.trayEl) return;
    this.trayEl.innerHTML = '';
    const content = document.createElement('div');
    content.className = 'pizzatron-tray-content';
    for (const type of this.getActiveToppings()) {
      const basket = document.createElement('div');
      basket.className = `pizzatron-tray-basket pizzatron-tray-basket--${type}`;
      basket.dataset.topping = type;
      basket.setAttribute('role', 'button');
      basket.setAttribute('aria-label', `סלסלת ${type}`);
      content.appendChild(basket);
    }
    this.trayEl.appendChild(content);
  }

  _renderHud() {
    const hud = this.container.querySelector('.pizzatron-hud');
    if (!hud) return;
    const maxStrikes = Number(this.config.maxStrikes) || 3;
    const heartsLeft = Math.max(0, maxStrikes - this.state.strikes);
    const heartsHtml = `<span class="pizzatron-hearts" aria-label="${heartsLeft} פסילות נותרו">${'♥'.repeat(heartsLeft)}${'♡'.repeat(this.state.strikes)}</span>`;

    const counterHtml = this.isEndless
      ? `<span class="pizzatron-counter" aria-label="פיצות שהושלמו">פיצות: <span id="pizzatron-orders-done">${this.state.ordersCompleted}</span></span>`
      : `<span class="pizzatron-counter" dir="ltr" aria-label="הזמנות שהושלמו"><span id="pizzatron-orders-done">${this.state.ordersCompleted}</span><span class="pizzatron-counter-sep">/</span><span id="pizzatron-orders-total">${this.state.ordersToWin}</span></span>`;

    hud.innerHTML = `${counterHtml}${heartsHtml}`;
  }

  computeArrivalX() {
    if (!this.boxEl) return 0;
    const boxCenter = this.boxEl.offsetLeft + this.boxEl.offsetWidth / 2;
    return boxCenter - TUNING.pizza.sizePx / 2;
  }

  readBeltTileWidth() {
    if (!this.beltEl) return 192;
    const raw = getComputedStyle(this.beltEl).getPropertyValue('--belt-tile-w').trim();
    const parsed = parseFloat(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 192;
  }

  startGameLoop() {
    const loop = () => {
      if (!this.isRunning || this.isPaused) return;
      this.advanceBelt();
      this.gameLoopId = requestAnimationFrame(loop);
    };
    this.gameLoopId = requestAnimationFrame(loop);
  }

  currentBeltSpeed() {
    const base = this.config.baseSpeedPxPerFrame ?? 0.65;
    const ramp = this.config.rampPerSpawn ?? 0.065;
    const maxRamp = this.config.maxRampSpawns ?? 12;
    const t = Math.min(this.state.spawnCounter, maxRamp);
    return base + t * ramp;
  }

  currentSpawnInterval() {
    const base = this.config.baseIntervalMs ?? 5800;
    const dec = this.config.decreasePerSpawnMs ?? 250;
    const min = this.config.minIntervalMs ?? 3300;
    return Math.max(min, base - this.state.spawnCounter * dec);
  }

  advanceBelt() {
    if (!this.beltEl || this.beltTileWidth <= 0) return;
    const speed = this.currentBeltSpeed();
    this.beltOffset = (this.beltOffset + speed) % this.beltTileWidth;
    this.beltEl.style.backgroundPositionX = `${this.beltOffset}px`;

    for (const p of this.state.belt) {
      if (p.phase !== 'riding') continue;
      p.x += speed;
      if (p.x >= this.pizzaArrivalX) {
        p.x = this.pizzaArrivalX;
        this.handlePizzaArrival(p);
      } else {
        p.pizzaEl.style.transform = `translateX(${p.x}px)`;
      }
    }
  }

  handlePizzaArrival(p) {
    p.phase = 'arrived';
    p.pizzaEl.classList.add('arrived');
    // Shrink and nestle the pizza neatly inside the lower square base of the open box
    const boxH = this.boxEl?.offsetHeight || 132;
    const targetScale = Math.min(0.62, Math.max(0.42, (boxH * 0.44) / TUNING.pizza.sizePx));
    const dropY = Math.round(boxH * 0.24);
    p.pizzaEl.style.transform = `translate(${p.x}px, ${dropY}px) scale(${targetScale.toFixed(3)})`;
    const correct = this.isCorrect(p.currentToppings, p.requiredToppings);
    if (correct) {
      p.markEl.textContent = '✓';
      if (typeof this.config.playSound === 'function') this.config.playSound('ding');
      p.removalTimer = setTimeout(() => {
        this.removePizza(p);
        this.onCorrectOrder();
      }, TUNING.pizza.holdMsOnArrival);
    } else {
      p.markEl.textContent = '✗';
      p.markEl.classList.add('pizzatron-pizza-mark--bad');
      this.state.strikes += 1;
      this._renderHud();

      const maxStrikes = Number(this.config.maxStrikes) || 3;
      if (this.state.strikes >= maxStrikes) {
        this.isRunning = false;
        if (this.spawnerId) {
          clearTimeout(this.spawnerId);
          this.spawnerId = null;
        }
        p.removalTimer = setTimeout(() => this.onWrongOrder(p), TUNING.pizza.holdMsOnArrival);
      } else {
        if (typeof this.config.playSound === 'function') this.config.playSound('error');
        p.removalTimer = setTimeout(() => this.removePizza(p), TUNING.pizza.holdMsOnArrival);
      }
    }
  }

  isCorrect(current, required) {
    const keys = new Set([...Object.keys(current), ...Object.keys(required)]);
    for (const k of keys) {
      if ((current[k] || 0) !== (required[k] || 0)) return false;
    }
    return true;
  }

  onCorrectOrder() {
    this.state.ordersCompleted += 1;
    this._renderHud();
    if (!this.isEndless && this.state.ordersCompleted >= this.state.ordersToWin) {
      this.isRunning = false;
      if (this.spawnerId) {
        clearTimeout(this.spawnerId);
        this.spawnerId = null;
      }
      if (this.config.onComplete) {
        this.config.onComplete({
          score: this.state.ordersCompleted,
          perfect: this.state.strikes === 0,
        });
      }
    }
  }

  onWrongOrder(pizza) {
    const reason = this.buildFailureReason(pizza);
    if (this.config.onGameOver) {
      this.config.onGameOver(reason, { score: this.state.ordersCompleted });
    }
  }

  buildFailureReason(pizza) {
    const required = pizza.requiredToppings;
    const current = pizza.currentToppings;
    const keys = new Set([...Object.keys(required), ...Object.keys(current)]);
    let hasMissing = false;
    let hasExtra = false;
    for (const k of keys) {
      const r = required[k] || 0;
      const c = current[k] || 0;
      if (c < r) hasMissing = true;
      else if (c > r) hasExtra = true;
    }
    if (hasMissing && !hasExtra) return 'חסרים מרכיבים בפיצה!';
    if (hasExtra && !hasMissing) return 'יותר מדי מרכיבים בפיצה!';
    return 'בוצעה הזמנה שגויה!';
  }

  removePizza(p) {
    if (p.removalTimer) {
      clearTimeout(p.removalTimer);
      p.removalTimer = null;
    }
    p.pizzaEl.classList.add('leaving');
    setTimeout(() => {
      p.pizzaEl.remove();
      const idx = this.state.belt.indexOf(p);
      if (idx >= 0) this.state.belt.splice(idx, 1);
    }, TUNING.pizza.fadeOutMs);
  }

  startSpawner() {
    const tick = () => {
      if (!this.isRunning || this.isPaused) return;
      this.spawnPizza();
      this.spawnerId = setTimeout(tick, this.currentSpawnInterval());
    };
    this.spawnerId = setTimeout(tick, this.currentSpawnInterval());
  }

  generateOrder(spawnCount) {
    const active = this.getActiveToppings();
    const baseTypes = this.config.baseTypes ?? 2;
    const rampEvery = this.config.rampPerSpawns ?? 4;
    const typesCap = this.config.typesCap ?? 3;

    const numTypes = Math.min(
      baseTypes + Math.floor(spawnCount / rampEvery),
      typesCap,
      active.length,
    );
    const types = shuffleInPlace([...active]).slice(0, numTypes);
    const order = {};
    for (const t of types) {
      order[t] = TUNING.order.perTypeMin + Math.floor(Math.random() * TUNING.order.perTypeRange);
    }
    return order;
  }

  buildOrderLabel(requiredToppings) {
    const label = document.createElement('div');
    label.className = 'pizzatron-pizza-order';
    const itemEls = {};
    for (const [type, count] of Object.entries(requiredToppings)) {
      const item = document.createElement('span');
      item.className = 'pizzatron-pizza-order-item';
      item.dataset.toppingType = type;
      const icon = document.createElement('span');
      icon.className = `pizzatron-pizza-order-icon pizzatron-pizza-order-icon--${type}`;
      const countEl = document.createElement('span');
      countEl.className = 'pizzatron-pizza-order-count';
      countEl.textContent = `×${count}`;
      item.appendChild(icon);
      item.appendChild(countEl);
      label.appendChild(item);
      itemEls[type] = item;
    }
    return { label, itemEls };
  }

  spawnPizza() {
    if (!this.beltTrackEl) return;
    const id = ++this.pizzaIdCounter;
    const requiredToppings = this.generateOrder(this.state.spawnCounter);
    this.state.spawnCounter += 1;

    const el = document.createElement('div');
    el.className = 'pizzatron-pizza';
    el.dataset.pizzaId = String(id);
    el.style.transform = `translateX(${-TUNING.pizza.sizePx}px)`;

    const { label: labelEl, itemEls: labelItemEls } = this.buildOrderLabel(requiredToppings);
    el.appendChild(labelEl);

    const markEl = document.createElement('div');
    markEl.className = 'pizzatron-pizza-mark';
    el.appendChild(markEl);

    this.beltTrackEl.appendChild(el);
    this.state.belt.push({
      id,
      x: -TUNING.pizza.sizePx,
      phase: 'riding',
      requiredToppings,
      currentToppings: {},
      placedTotal: 0,
      pizzaEl: el,
      labelEl,
      labelItemEls,
      markEl,
      removalTimer: null,
    });
  }

  // --- Drag and drop ---

  onTrayPointerDown(e) {
    if (!this.isRunning || this.isPaused) return;
    const basket = e.target.closest('.pizzatron-tray-basket');
    if (!basket) return;
    const type = basket.dataset.topping;
    if (!type) return;
    e.preventDefault();

    if (typeof this.config.playSound === 'function') this.config.playSound('tap');

    const ghost = document.createElement('div');
    ghost.className = `pizzatron-drag-ghost pizzatron-drag-ghost--${type}`;
    ghost.style.left = `${e.clientX}px`;
    ghost.style.top = `${e.clientY}px`;
    document.body.appendChild(ghost);

    this.drag = { type, ghost, pointerId: e.pointerId, originEl: basket };

    try {
      basket.setPointerCapture(e.pointerId);
    } catch {
      /* setPointerCapture may throw if pointer is inactive */
    }
    basket.addEventListener('pointermove', this._onDragMove);
    basket.addEventListener('pointerup', this._onDragEnd);
    basket.addEventListener('pointercancel', this._onDragEnd);
  }

  onDragMove(e) {
    if (!this.drag || e.pointerId !== this.drag.pointerId) return;
    this.drag.ghost.style.left = `${e.clientX}px`;
    this.drag.ghost.style.top = `${e.clientY}px`;
  }

  onDragEnd(e) {
    if (!this.drag || e.pointerId !== this.drag.pointerId) return;
    const { type } = this.drag;
    const target = this.findPizzaUnder(e.clientX, e.clientY);
    if (target) {
      this.addTopping(target, type);
    }
    this._cancelDrag();
  }

  findPizzaUnder(clientX, clientY) {
    for (let i = this.state.belt.length - 1; i >= 0; i -= 1) {
      const p = this.state.belt[i];
      if (p.phase !== 'riding') continue;
      const rect = p.pizzaEl.getBoundingClientRect();
      if (
        clientX >= rect.left &&
        clientX <= rect.right &&
        clientY >= rect.top &&
        clientY <= rect.bottom
      ) {
        return p;
      }
    }
    return null;
  }

  addTopping(pizza, type) {
    pizza.currentToppings[type] = (pizza.currentToppings[type] || 0) + 1;
    pizza.placedTotal += 1;

    const pos = this.placeNthTopping(pizza.placedTotal);
    const toppingEl = document.createElement('div');
    toppingEl.className = `pizzatron-topping pizzatron-topping--${type}`;
    toppingEl.style.transform = `translate(${pos.x}px, ${pos.y}px) rotate(${pos.rotation}deg)`;
    pizza.pizzaEl.appendChild(toppingEl);

    if (typeof this.config.playSound === 'function') this.config.playSound('pop');

    const required = pizza.requiredToppings[type] || 0;
    const current = pizza.currentToppings[type];
    const itemEl = pizza.labelItemEls[type];
    if (itemEl && required > 0 && current >= required) {
      itemEl.classList.add('fulfilled');
    }

    if (!this.firstInteractionFired && this.config.onInteraction) {
      this.firstInteractionFired = true;
      this.config.onInteraction();
    }
  }

  placeNthTopping(n) {
    const pizzaRadius = TUNING.pizza.sizePx / 2;
    const toppingRadius = TUNING.topping.sizePx / 2;
    const angle = n * GOLDEN_ANGLE;
    const r = Math.sqrt(n) * TUNING.topping.spiralScale;
    const clamped = Math.min(r, pizzaRadius - toppingRadius);
    return {
      x: Math.cos(angle) * clamped,
      y: Math.sin(angle) * clamped,
      rotation: Math.random() * TUNING.topping.rotationJitterDeg,
    };
  }

  render() {
    this.container.innerHTML = `
      <style>${START_OVERLAY_STYLES}\n${styles}</style>
      <div class="pizzatron-game" dir="rtl">
        <div class="pizzatron-hud"></div>
        <div class="pizzatron-belt-zone" id="pizzatron-belt-zone">
          <div class="pizzatron-belt-track">
            <div class="pizzatron-belt" id="pizzatron-belt"></div>
            <div class="pizzatron-box"></div>
          </div>
        </div>
        <div class="pizzatron-tray" id="pizzatron-tray"></div>
      </div>
    `;
  }

  destroy() {
    this.isRunning = false;
    this.isPaused = false;
    if (this.gameLoopId) {
      cancelAnimationFrame(this.gameLoopId);
      this.gameLoopId = null;
    }
    if (this.spawnerId) {
      clearTimeout(this.spawnerId);
      this.spawnerId = null;
    }
    if (this._onResize) {
      window.removeEventListener('resize', this._onResize);
      this._onResize = null;
    }
    if (this.trayEl) {
      this.trayEl.removeEventListener('pointerdown', this._onTrayPointerDown);
    }
    if (this._removeStartOverlay) {
      this._removeStartOverlay();
      this._removeStartOverlay = null;
    }
    this._cancelDrag();
    for (const p of this.state.belt) {
      if (p.removalTimer) clearTimeout(p.removalTimer);
    }
    this.state.belt = [];
    this.beltEl = null;
    this.beltTrackEl = null;
    this.boxEl = null;
    this.trayEl = null;
    this.container.innerHTML = '';
  }
}
