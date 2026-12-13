import styles from './layer_cake.css?inline';
import { START_OVERLAY_STYLES, formatDurationMs, showStartOverlay } from './game_start_overlay.js';
import { playGameSound, playMusicalNote } from './game_audio.js';

// Patisserie stacking game: a hand-painted gouache cake tier slides back and
// forth above the cake. Tap to drop it. Overhang is trimmed off and tumbles
// away. Near-perfect drops snap with ascending musical chimes — and every 5
// consecutive Perfect Snaps places a Golden Caramel tier and widens the cake!

const ASSETS = {
  stand: new URL('./assets/cake/cake_stand.png', import.meta.url).href,
  cherry: new URL('./assets/cake/cherry_topper.png', import.meta.url).href,
  tile: new URL('./assets/tiles/cake.png', import.meta.url).href,
};

const FLAVORS = ['chocolate', 'vanilla', 'strawberry', 'pistachio'];
const PERFECT_NOTES = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];

const CAKE_SVG = `<svg class="cake-hud-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19h16v-5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v5z"/><path d="M7 12V9a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v3"/><path d="M12 7V4"/><circle cx="12" cy="3" r="1"/></svg>`;

const DIFFICULTY_PRESETS = {
  easy: {
    toStack: 12,
    baseWidth: 0.68,
    baseSpeed: 0.44,
    speedPerLayer: 0.04,
    maxSpeed: 0.95,
    perfectTolerance: 0.024,
    endless: false,
  },
  medium: {
    toStack: 18,
    baseWidth: 0.6,
    baseSpeed: 0.55,
    speedPerLayer: 0.045,
    maxSpeed: 1.3,
    perfectTolerance: 0.016,
    endless: false,
  },
  hard: {
    toStack: 26,
    baseWidth: 0.5,
    baseSpeed: 0.68,
    speedPerLayer: 0.042,
    maxSpeed: 1.65,
    perfectTolerance: 0.011,
    endless: false,
  },
  endless: {
    toStack: Infinity,
    baseWidth: 0.6,
    baseSpeed: 0.55,
    speedPerLayer: 0.035,
    maxSpeed: 1.85,
    perfectTolerance: 0.015,
    endless: true,
  },
};

const TUNING = {
  slide: {
    overhang: 0.75,
    clearance: 0.05,
    maxFrameSec: 0.1,
  },
  widenStep: 0.06,
  widenEveryPerfects: 5,
  camera: { keepBelow: 6 },
  pacing: { trimFallMs: 700, endDelayMs: 650 },
};

let layerCakeIntroPending = true;

export class LayerCakeGame {
  static resetSession() {
    layerCakeIntroPending = true;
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
      },
      preset,
      config,
    );

    this.isEndless = Boolean(this.config.endless || this.difficulty === 'endless');
    if (this.isEndless) {
      this.config.toStack = Infinity;
    }

    this.state = {
      layers: [], // placed: { left, width, flavor, el } — index 0 is the base
      moving: null, // { left, width, dir, flavor, el }
      isRunning: false,
      isPaused: false,
      perfectStreak: 0,
    };

    this.gameEl = null;
    this.fieldEl = null;
    this.stackEl = null;
    this.stackedEl = null;
    this.targetEl = null;
    this.toastEl = null;
    this.removeStartOverlay = null;
    this.rafId = null;
    this.lastTs = null;
    this.timeouts = new Set();
    this.firstInteractionFired = false;

    this._loop = this.loop.bind(this);
    this._onPointerDown = this.onPointerDown.bind(this);
    this._onKeyDown = this.onKeyDown.bind(this);
  }

  _applyDifficulty(nextDifficulty) {
    const preset = DIFFICULTY_PRESETS[nextDifficulty] || DIFFICULTY_PRESETS.medium;
    this.difficulty = nextDifficulty;
    this.isEndless = Boolean(preset.endless || nextDifficulty === 'endless');
    Object.assign(this.config, preset, {
      difficulty: nextDifficulty,
      toStack: this.isEndless ? Infinity : preset.toStack,
    });
    // Reset base layer width preview on stand
    if (this.state.layers.length === 1) {
      const base = this.state.layers[0];
      const w = this.config.baseWidth;
      base.left = (1 - w) / 2;
      base.width = w;
      this.positionLayer(base.el, base.left, base.width, 0);
    }
    this._updateCounterHud();
  }

  start() {
    this.render();
    this.gameEl = this.container.querySelector('.cake-game');
    this.fieldEl = this.container.querySelector('.cake-field');
    this.stackEl = this.container.querySelector('.cake-stack');
    this.stackedEl = this.container.querySelector('#cake-stacked');
    this.targetEl = this.container.querySelector('#cake-target');
    this.toastEl = this.container.querySelector('.cake-toast');
    this.fieldEl.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('keydown', this._onKeyDown);

    const baseWidth = this.config.baseWidth ?? 0.6;
    this.placeLayer({ left: (1 - baseWidth) / 2, width: baseWidth });
    this._updateCounterHud();

    if (layerCakeIntroPending) {
      layerCakeIntroPending = false;
      const progress = this.config.progress || null;
      const instructions = this.isEndless
        ? 'הקישו כדי להניח כל שכבה בדיוק מעל הקודמת! 5 הנחות מושלמות ברצף מרחיבות את העוגה עם שכבת קרמל זהובה.'
        : 'הקישו כדי להניח שכבה. מה שבולט נחתך! 5 הנחות מושלמות ברצף מרחיבות את העוגה עם שכבת קרמל זהובה.';

      this.removeStartOverlay = showStartOverlay(this.gameEl, {
        emoji: '',
        title: 'עוגת שכבות',
        instructions,
        difficulties: this.config.difficultyOptions || undefined,
        selectedDifficulty: this.difficulty,
        stars: progress ? progress.stars : undefined,
        getBestLabel: (diffKey) => {
          const tier = progress?.tiers?.[diffKey];
          if (!tier) return '';
          if (diffKey === 'endless' && typeof tier.bestScore === 'number') {
            return `שיא שכבות: ${tier.bestScore}`;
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
          this.removeStartOverlay = null;
          this.beginPlay();
        },
      });

      const emojiEl = this.gameEl.querySelector('.game-start-emoji');
      if (emojiEl) {
        emojiEl.innerHTML = `<img class="cake-start-img" src="${ASSETS.tile}" alt="" />`;
      }
    } else {
      this.beginPlay();
    }
  }

  beginPlay() {
    if (this.state.isRunning) return;
    this.state.isRunning = true;
    if (!this.firstInteractionFired && this.config.onInteraction) {
      this.firstInteractionFired = true;
      this.config.onInteraction();
    }
    this.spawnMoving();
    if (!this.state.isPaused) this.startLoop();
  }

  // --- Pause / Resume ---

  pause() {
    this.state.isPaused = true;
    this.stopLoop();
    if (this.gameEl) this.gameEl.classList.add('is-paused');
  }

  resume() {
    this.state.isPaused = false;
    if (this.gameEl) this.gameEl.classList.remove('is-paused');
    if (this.state.isRunning) this.startLoop();
  }

  startLoop() {
    if (this.rafId) return;
    this.lastTs = null;
    this.rafId = requestAnimationFrame(this._loop);
  }

  stopLoop() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    this.lastTs = null;
  }

  // --- Loop ---

  stackedCount() {
    return this.state.layers.length - 1;
  }

  speed() {
    const base = this.config.baseSpeed ?? 0.55;
    const per = this.config.speedPerLayer ?? 0.045;
    const max = this.config.maxSpeed ?? 1.3;
    return Math.min(max, base + this.stackedCount() * per);
  }

  loop(ts) {
    this.rafId = null;
    if (!this.state.isRunning || this.state.isPaused) return;
    const dt =
      this.lastTs === null ? 0 : Math.min(TUNING.slide.maxFrameSec, (ts - this.lastTs) / 1000);
    this.lastTs = ts;

    const m = this.state.moving;
    if (m) {
      const { minLeft, maxLeft } = this.slideRange(m.width);
      m.left += m.dir * this.speed() * dt;
      if (m.left <= minLeft) {
        m.left = minLeft;
        m.dir = 1;
      } else if (m.left >= maxLeft) {
        m.left = maxLeft;
        m.dir = -1;
      }
      this.positionLayer(m.el, m.left, m.width, this.state.layers.length);
    }
    this.rafId = requestAnimationFrame(this._loop);
  }

  slideRange(width) {
    const top = this.state.layers[this.state.layers.length - 1];
    const gap = TUNING.slide.clearance;
    return {
      minLeft: Math.min(-width * TUNING.slide.overhang, top.left - width - gap),
      maxLeft: Math.max(1 - width * TUNING.slide.overhang, top.left + top.width + gap),
    };
  }

  // --- Layers ---

  flavorFor(index) {
    return FLAVORS[index % FLAVORS.length];
  }

  makeLayerEl(index, extraClass = '', flavorOverride = null) {
    const flavor = flavorOverride || this.flavorFor(index);
    const el = document.createElement('div');
    el.className = `cake-layer cake-layer--${flavor} ${extraClass}`.trim();
    this.stackEl.appendChild(el);
    return el;
  }

  positionLayer(el, left, width, index) {
    el.style.setProperty('--l', left.toFixed(4));
    el.style.setProperty('--w', width.toFixed(4));
    el.style.setProperty('--i', String(index));
  }

  placeLayer({ left, width, flavor = null, perfect = false }) {
    const index = this.state.layers.length;
    const classes = ['cake-layer--placed'];
    if (perfect) classes.push('cake-layer--perfect-flash');
    const el = this.makeLayerEl(index, classes.join(' '), flavor);
    this.positionLayer(el, left, width, index);
    this.state.layers.push({ left, width, flavor: flavor || this.flavorFor(index), el });
    this.updateCamera();
  }

  spawnMoving() {
    const top = this.state.layers[this.state.layers.length - 1];
    const index = this.state.layers.length;
    const fromLeft = index % 2 === 1;
    const { minLeft, maxLeft } = this.slideRange(top.width);
    const left = fromLeft ? minLeft : maxLeft;
    const flavor = this.flavorFor(index);
    const el = this.makeLayerEl(index, 'cake-layer--moving', flavor);
    this.state.moving = { left, width: top.width, dir: fromLeft ? 1 : -1, flavor, el };
    this.positionLayer(el, left, top.width, index);
  }

  updateCamera() {
    const offset = Math.max(0, this.state.layers.length - TUNING.camera.keepBelow);
    this.stackEl.style.setProperty('--cam', String(offset));
  }

  // --- Input ---

  onPointerDown(e) {
    if (e.button !== undefined && e.button > 0) return;
    e.preventDefault();
    this.drop();
  }

  onKeyDown(e) {
    if (e.code !== 'Space' && e.key !== ' ' && e.key !== 'Enter') return;
    if (!this.state.isRunning) return;
    e.preventDefault();
    if (!e.repeat) this.drop();
  }

  drop() {
    const m = this.state.moving;
    if (!m || !this.state.isRunning || this.state.isPaused) return;
    this.state.moving = null;
    const below = this.state.layers[this.state.layers.length - 1];
    const index = this.state.layers.length;
    const tolerance = this.config.perfectTolerance ?? 0.016;

    // Near-perfect: snap onto the layer below, no trim!
    if (Math.abs(m.left - below.left) <= tolerance) {
      m.el.remove();
      this.state.perfectStreak += 1;

      const isWidenMilestone = this.state.perfectStreak % TUNING.widenEveryPerfects === 0;
      let nextLeft = below.left;
      let nextWidth = below.width;
      let placedFlavor = m.flavor;

      if (isWidenMilestone) {
        placedFlavor = 'gold';
        const maxW = this.config.baseWidth ?? 0.6;
        const grown = Math.min(maxW, below.width + TUNING.widenStep);
        const center = below.left + below.width / 2;
        nextWidth = grown;
        nextLeft = Math.max(0.04, Math.min(0.96 - grown, center - grown / 2));
        playGameSound('golden');
        this.showToast('התרחבות! ✨', 'special');
      } else {
        const note =
          PERFECT_NOTES[Math.min(this.state.perfectStreak - 1, PERFECT_NOTES.length - 1)];
        playMusicalNote(note, 0.2);
        this.showToast(
          this.state.perfectStreak > 1 ? `מושלם ×${this.state.perfectStreak}!` : 'מושלם!',
          'good',
        );
      }

      this.placeLayer({ left: nextLeft, width: nextWidth, flavor: placedFlavor, perfect: true });
      this.afterPlace();
      return;
    }

    this.state.perfectStreak = 0;

    const overlapLeft = Math.max(m.left, below.left);
    const overlapRight = Math.min(m.left + m.width, below.left + below.width);
    const overlap = overlapRight - overlapLeft;

    if (overlap <= 0) {
      playGameSound('error');
      this.dropPiece(m.el, m.left, m.width, index, m.flavor);
      this.showToast('השכבה נפלה!', 'bad');
      const finalCount = this.stackedCount();
      const msg = this.isEndless ? `העוגה הגיעה ל-${finalCount} שכבות!` : 'השכבה נפלה מהעוגה!';
      this.finish(
        () =>
          this.config.onGameOver &&
          (this.isEndless
            ? this.config.onGameOver(msg, { score: finalCount })
            : this.config.onGameOver(msg)),
      );
      return;
    }

    playGameSound('pop');
    m.el.remove();
    if (m.left < below.left) this.dropPiece(null, m.left, below.left - m.left, index, m.flavor);
    else this.dropPiece(null, overlapRight, m.left + m.width - overlapRight, index, m.flavor);
    this.placeLayer({ left: overlapLeft, width: overlap, flavor: m.flavor });
    this.afterPlace();
  }

  afterPlace() {
    const stacked = this.stackedCount();
    this._updateCounterHud();
    if (!this.isEndless && stacked >= this.config.toStack) {
      const top = this.state.layers[this.state.layers.length - 1];
      const cherry = this.container.querySelector('.cake-cherry');
      if (cherry) {
        cherry.style.setProperty('--i', String(this.state.layers.length));
        cherry.style.setProperty('--c', (top.left + top.width / 2).toFixed(4));
      }
      playGameSound('golden');
      this.gameEl.classList.add('cake-game--done');
      this.finish(() => this.config.onComplete && this.config.onComplete());
      return;
    }
    this.spawnMoving();
  }

  dropPiece(el, left, width, index, flavor = null) {
    const piece = el || this.makeLayerEl(index, '', flavor);
    piece.classList.remove('cake-layer--moving');
    piece.classList.add(
      'cake-layer--falling',
      left < 0.5 ? 'cake-layer--fall-left' : 'cake-layer--fall-right',
    );
    this.positionLayer(piece, left, width, index);
    this.later(() => piece.remove(), TUNING.pacing.trimFallMs);
  }

  finish(callback) {
    this.state.isRunning = false;
    this.stopLoop();
    this.later(callback, TUNING.pacing.endDelayMs);
  }

  // --- View helpers ---

  later(fn, ms) {
    const id = setTimeout(() => {
      this.timeouts.delete(id);
      fn();
    }, ms);
    this.timeouts.add(id);
  }

  _updateCounterHud() {
    if (this.stackedEl) this.stackedEl.textContent = String(this.stackedCount());
    if (this.targetEl) {
      this.targetEl.textContent = this.isEndless ? '∞' : String(this.config.toStack);
    }
  }

  showToast(text, kind) {
    if (!this.toastEl) return;
    this.toastEl.textContent = text;
    this.toastEl.className = `cake-toast cake-toast--${kind}`;
    void this.toastEl.offsetWidth;
    this.toastEl.classList.add('cake-toast--show');
  }

  render() {
    this.container.innerHTML = `
      <style>${START_OVERLAY_STYLES}\n${styles}</style>
      <div class="cake-game" dir="rtl">
        <div class="cake-hud">
          <span class="cake-hint">הקישו כדי להניח שכבה</span>
          <span class="cake-counter" dir="ltr" aria-label="שכבות">
            ${CAKE_SVG}<span id="cake-stacked">0</span><span class="cake-counter-sep">/</span><span id="cake-target">${this.isEndless ? '∞' : this.config.toStack}</span>
          </span>
        </div>
        <div class="cake-field" role="button" aria-label="הקישו כדי להניח שכבה">
          <div class="cake-stack">
            <img class="cake-stand-img" src="${ASSETS.stand}" alt="" draggable="false" aria-hidden="true" />
            <div class="cake-cherry" aria-hidden="true">
              <img class="cake-cherry-img" src="${ASSETS.cherry}" alt="" draggable="false" />
            </div>
          </div>
          <div class="cake-toast" aria-live="polite"></div>
        </div>
        <div class="cake-pause-curtain" aria-hidden="true">מושהה</div>
      </div>
    `;
  }

  destroy() {
    this.state.isRunning = false;
    this.state.isPaused = false;
    this.stopLoop();
    for (const id of this.timeouts) clearTimeout(id);
    this.timeouts.clear();
    if (this.fieldEl) this.fieldEl.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('keydown', this._onKeyDown);
    if (this.removeStartOverlay) {
      this.removeStartOverlay();
      this.removeStartOverlay = null;
    }
    this.state.layers = [];
    this.state.moving = null;
    this.gameEl = null;
    this.fieldEl = null;
    this.stackEl = null;
    this.stackedEl = null;
    this.targetEl = null;
    this.toastEl = null;
    this.container.innerHTML = '';
  }
}
