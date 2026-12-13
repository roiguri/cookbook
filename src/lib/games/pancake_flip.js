import styles from './pancake_flip.css?inline';
import { START_OVERLAY_STYLES, formatDurationMs, showStartOverlay } from './game_start_overlay.js';
import { playGameSound } from './game_audio.js';

// Timing game on a warm cast-iron stovetop: batter pours into 2–4 skillets
// and cooks. Tap when golden to flip, tap again when side 2 is golden (butter
// & syrup!) to serve. Rare blueberry pancakes award +2! Supports Easy (2 pans),
// Medium (3 pans), Hard (4 pans 2×2), and Endless Brunch Rush (unlocks 4th pan
// at 8 served + combo multiplier & sweet-spot bonus).

const ASSETS = {
  skillet: new URL('./assets/pancake/skillet.png', import.meta.url).href,
  batter: new URL('./assets/pancake/batter.png', import.meta.url).href,
  golden: new URL('./assets/pancake/golden.png', import.meta.url).href,
  perfect: new URL('./assets/pancake/perfect.png', import.meta.url).href,
  burnt: new URL('./assets/pancake/burnt.png', import.meta.url).href,
  blueberry: new URL('./assets/pancake/blueberry.png', import.meta.url).href,
  tile: new URL('./assets/tiles/pancake.png', import.meta.url).href,
};

const STACK_SVG = `<svg class="pancake-stack-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="12" cy="8" rx="8" ry="3"/><path d="M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3"/><path d="M4 16c0 1.66 3.58 3 8 3s8-1.34 8-3"/></svg>`;

const DIFFICULTY_PRESETS = {
  easy: {
    pans: 2,
    toServe: 6,
    maxStrikes: 4,
    baseSideSec: 4.2,
    decreasePerServeSec: 0.14,
    minSideSec: 3.0,
    goldenFrom: 0.52,
    blueberryChance: 0.16,
    endless: false,
  },
  medium: {
    pans: 3,
    toServe: 10,
    maxStrikes: 3,
    baseSideSec: 3.4,
    decreasePerServeSec: 0.15,
    minSideSec: 2.2,
    goldenFrom: 0.6,
    blueberryChance: 0.14,
    endless: false,
  },
  hard: {
    pans: 4,
    toServe: 16,
    maxStrikes: 2,
    baseSideSec: 2.8,
    decreasePerServeSec: 0.12,
    minSideSec: 1.7,
    goldenFrom: 0.65,
    blueberryChance: 0.14,
    endless: false,
  },
  endless: {
    pans: 3,
    expandToPans: 4,
    expandAtServed: 8,
    toServe: Infinity,
    maxStrikes: 3,
    baseSideSec: 3.3,
    decreasePerServeSec: 0.08,
    minSideSec: 1.5,
    goldenFrom: 0.6,
    blueberryChance: 0.16,
    endless: true,
  },
};

const TUNING = {
  pour: {
    firstDelaySec: [0.3, 1.4],
    delaySec: [0.6, 1.8],
  },
  pacing: {
    burntHoldSec: 0.8,
    maxFrameSec: 0.1,
    winDelayMs: 450,
    loseDelayMs: 450,
  },
};

let pancakeIntroPending = true;

function randomIn([lo, hi]) {
  return lo + Math.random() * (hi - lo);
}

export class PancakeFlipGame {
  static resetSession() {
    pancakeIntroPending = true;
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
      this.config.toServe = Infinity;
    }

    this.state = {
      pans: [],
      panCount: this.config.pans,
      served: 0,
      score: 0,
      streak: 0,
      strikes: 0,
      isRunning: false,
      isPaused: false,
    };

    this.shellEl = null;
    this.stoveEl = null;
    this.servedEl = null;
    this.targetEl = null;
    this.streakEl = null;
    this.strikesWrapEl = null;
    this.strikePipsEls = [];
    this.toastEl = null;
    this.bannerEl = null;
    this.removeStartOverlay = null;
    this.rafId = null;
    this.lastTs = null;
    this.endTimeoutId = null;
    this.toastTimeoutId = null;
    this.bannerTimeoutId = null;
    this.firstInteractionFired = false;

    this._loop = this.loop.bind(this);
    this._onStoveClick = this.onStoveClick.bind(this);
  }

  _applyDifficulty(nextDifficulty) {
    const preset = DIFFICULTY_PRESETS[nextDifficulty] || DIFFICULTY_PRESETS.medium;
    this.difficulty = nextDifficulty;
    this.isEndless = Boolean(preset.endless || nextDifficulty === 'endless');
    Object.assign(this.config, preset, {
      difficulty: nextDifficulty,
      toServe: this.isEndless ? Infinity : preset.toServe,
    });
    this.state.panCount = preset.pans;
    this._buildPans();
    this._renderStrikes();
    this._updateCounterHud();
  }

  start() {
    this.render();
    this.shellEl = this.container.querySelector('.pancake-game');
    this.stoveEl = this.container.querySelector('.pancake-stove');
    this.servedEl = this.container.querySelector('#pancake-served');
    this.targetEl = this.container.querySelector('#pancake-target');
    this.streakEl = this.container.querySelector('.pancake-streak');
    this.strikesWrapEl = this.container.querySelector('.pancake-strikes');
    this.toastEl = this.container.querySelector('.pancake-toast');
    this.bannerEl = this.container.querySelector('.pancake-banner');

    this._buildPans();
    this._renderStrikes();
    this._updateCounterHud();
    this.stoveEl.addEventListener('click', this._onStoveClick);

    if (pancakeIntroPending) {
      pancakeIntroPending = false;
      const progress = this.config.progress || null;
      const instructions = this.isEndless
        ? 'הפכו והגישו כשהפנקייק זהוב! פנקייק אוכמניות שווה +2, ובאמצע הטבעת הירוקה תקבלו בונוס מושלם!'
        : 'הקישו על המחבת כשהפנקייק זהוב כדי להפוך, ושוב כשהצד השני זהוב כדי להגיש. פנקייק אוכמניות שווה +2!';

      this.removeStartOverlay = showStartOverlay(this.shellEl, {
        emoji: '',
        title: 'מחבת הפנקייקים',
        instructions,
        difficulties: this.config.difficultyOptions || undefined,
        selectedDifficulty: this.difficulty,
        stars: progress ? progress.stars : undefined,
        getBestLabel: (diffKey) => {
          const tier = progress?.tiers?.[diffKey];
          if (!tier) return '';
          if (diffKey === 'endless' && typeof tier.bestScore === 'number') {
            return `שיא פנקייקים: ${tier.bestScore} נק׳`;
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

      const emojiEl = this.shellEl.querySelector('.game-start-emoji');
      if (emojiEl) {
        emojiEl.innerHTML = `<img class="pancake-start-img" src="${ASSETS.tile}" alt="" />`;
      }
    } else {
      this.beginPlay();
    }
  }

  _createPanHtml(index) {
    const goldenDeg = Math.round((this.config.goldenFrom ?? 0.6) * 360);
    return `
      <button class="pancake-pan" type="button" data-index="${index}" data-zone="empty" style="--golden-deg: ${goldenDeg}deg;">
        <span class="pancake-ring" aria-hidden="true"></span>
        <img class="pancake-skillet-img" src="${ASSETS.skillet}" alt="" draggable="false" aria-hidden="true" />
        <span class="pancake-cake" aria-hidden="true">
          <img class="pancake-cake-img" src="" alt="" draggable="false" />
        </span>
        <span class="pancake-smoke" aria-hidden="true"></span>
      </button>
    `;
  }

  _buildPans() {
    if (!this.stoveEl) return;
    this.stoveEl.classList.toggle('pancake-stove--2', this.state.panCount === 2);
    this.stoveEl.classList.toggle('pancake-stove--4', this.state.panCount >= 4);
    this.stoveEl.innerHTML = Array.from({ length: this.state.panCount })
      .map((_, i) => this._createPanHtml(i))
      .join('');
    this.state.pans = Array.from(this.stoveEl.querySelectorAll('.pancake-pan')).map((el) => ({
      el,
      cakeEl: el.querySelector('.pancake-cake'),
      cakeImgEl: el.querySelector('.pancake-cake-img'),
      phase: 'empty', // empty | side1 | side2 | burnt
      progress: 0,
      isBlueberry: false,
      wait: randomIn(TUNING.pour.firstDelaySec),
    }));
    this.state.pans.forEach((pan) => this.paintPan(pan));
  }

  _addFourthPan() {
    if (!this.stoveEl || this.state.pans.length >= 4) return;
    this.state.panCount = 4;
    this.stoveEl.classList.add('pancake-stove--4');
    const wrapper = document.createElement('div');
    wrapper.innerHTML = this._createPanHtml(3).trim();
    const el = wrapper.firstElementChild;
    this.stoveEl.appendChild(el);
    const pan = {
      el,
      cakeEl: el.querySelector('.pancake-cake'),
      cakeImgEl: el.querySelector('.pancake-cake-img'),
      phase: 'empty',
      progress: 0,
      isBlueberry: false,
      wait: 0.7,
    };
    this.state.pans.push(pan);
    this.paintPan(pan);
    this._showBanner('המחבת הרביעית התחממה!');
  }

  beginPlay() {
    if (this.state.isRunning) return;
    this.state.isRunning = true;
    if (!this.firstInteractionFired && this.config.onInteraction) {
      this.firstInteractionFired = true;
      this.config.onInteraction();
    }
    if (!this.state.isPaused) this.startLoop();
  }

  // --- Pause / Resume ---

  pause() {
    this.state.isPaused = true;
    this.stopLoop();
    if (this.stoveEl) this.stoveEl.classList.add('pancake-stove--paused');
    if (this.shellEl) this.shellEl.classList.add('is-paused');
  }

  resume() {
    this.state.isPaused = false;
    if (this.stoveEl) this.stoveEl.classList.remove('pancake-stove--paused');
    if (this.shellEl) this.shellEl.classList.remove('is-paused');
    if (this.state.isRunning) this.startLoop();
  }

  // --- Loop ---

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

  loop(ts) {
    this.rafId = null;
    if (!this.state.isRunning || this.state.isPaused) return;
    const dt =
      this.lastTs === null ? 0 : Math.min(TUNING.pacing.maxFrameSec, (ts - this.lastTs) / 1000);
    this.lastTs = ts;
    for (const pan of this.state.pans) {
      this.advancePan(pan, dt);
      if (!this.state.isRunning) return;
    }
    this.rafId = requestAnimationFrame(this._loop);
  }

  sideSeconds() {
    const base = this.config.baseSideSec ?? 3.4;
    const dec = this.config.decreasePerServeSec ?? 0.15;
    const min = this.config.minSideSec ?? 2.2;
    return Math.max(min, base - this.state.served * dec);
  }

  advancePan(pan, dt) {
    if (pan.phase === 'empty') {
      pan.wait -= dt;
      if (pan.wait <= 0) {
        pan.phase = 'side1';
        pan.progress = 0;
        const chance = this.config.blueberryChance ?? 0.14;
        pan.isBlueberry = Math.random() < chance;
        playGameSound('pop');
        this.paintPan(pan, 'pour');
      }
      return;
    }
    if (pan.phase === 'burnt') {
      pan.wait -= dt;
      if (pan.wait <= 0) this.emptyPan(pan);
      return;
    }
    pan.progress += dt / this.sideSeconds();
    if (pan.progress >= 1) {
      pan.phase = 'burnt';
      pan.wait = TUNING.pacing.burntHoldSec;
      this.paintPan(pan);
      playGameSound('error');
      this.addStrike('נשרף!', pan);
      return;
    }
    this.paintPan(pan);
  }

  emptyPan(pan) {
    pan.phase = 'empty';
    pan.progress = 0;
    pan.isBlueberry = false;
    pan.wait = randomIn(TUNING.pour.delaySec);
    this.paintPan(pan);
  }

  _multiplier() {
    if (!this.isEndless) return 1;
    if (this.state.streak >= 10) return 3;
    if (this.state.streak >= 5) return 2;
    return 1;
  }

  _isSweetSpot(progress) {
    const gf = this.config.goldenFrom ?? 0.6;
    const span = 1 - gf;
    return progress >= gf + span * 0.25 && progress <= gf + span * 0.75;
  }

  // --- Input ---

  onStoveClick(e) {
    const panEl = e.target.closest('.pancake-pan');
    if (!panEl || !this.state.isRunning || this.state.isPaused) return;
    const pan = this.state.pans.find((p) => p.el === panEl);
    if (!pan || pan.phase === 'empty' || pan.phase === 'burnt') return;

    const goldenFrom = this.config.goldenFrom ?? 0.6;
    if (pan.progress < goldenFrom) {
      playGameSound('error');
      this.addStrike('עוד לא מוכן!', pan);
      if (this.state.isRunning) this.emptyPan(pan);
      return;
    }

    if (pan.phase === 'side1') {
      pan.phase = 'side2';
      pan.progress = 0;
      playGameSound('flip');
      this.paintPan(pan, 'flip');
      return;
    }

    // Second side golden -> serve!
    const isBlueberry = pan.isBlueberry;
    const isSweet = this._isSweetSpot(pan.progress);
    const baseServe = isBlueberry ? 2 : 1;
    const baseScore = isBlueberry ? 2 : isSweet && this.isEndless ? 2 : 1;

    this.state.streak += 1;
    const mult = this._multiplier();
    const pts = baseScore * mult;

    this.state.served += baseServe;
    this.state.score += pts;
    this._updateCounterHud();
    this._updateStreakHud();

    playGameSound(isBlueberry || (isSweet && this.isEndless) ? 'golden' : 'ding');
    this.paintPan(pan, 'serve');
    this.emptyPan(pan);

    const toastText = isBlueberry
      ? `אוכמניות! +${this.isEndless ? pts : baseServe}`
      : isSweet && this.isEndless
        ? `מושלם! +${pts}`
        : mult > 1
          ? `מעולה! +${pts}`
          : 'מעולה!';
    this.showToast(toastText, pan, isBlueberry || (isSweet && this.isEndless) ? 'special' : 'good');

    if (
      this.isEndless &&
      this.config.expandAtServed &&
      this.state.served >= this.config.expandAtServed &&
      this.state.panCount < (this.config.expandToPans || 4)
    ) {
      this._addFourthPan();
    }

    if (!this.isEndless && this.state.served >= this.config.toServe) {
      this.finish(
        () => this.config.onComplete && this.config.onComplete(),
        TUNING.pacing.winDelayMs,
      );
    }
  }

  addStrike(text, pan) {
    this.state.streak = 0;
    this._updateStreakHud();
    this.state.strikes += 1;
    const pip = this.strikePipsEls[this.state.strikes - 1];
    if (pip) pip.classList.add('pancake-strike-pip--filled');
    this.showToast(text, pan, 'bad');
    if (this.state.strikes >= this.config.maxStrikes) {
      const msg = this.isEndless
        ? `סיום הבראנץ׳! צברתם ${this.state.score} נקודות`
        : 'יותר מדי פנקייקים הלכו לפח!';
      this.finish(
        () =>
          this.config.onGameOver &&
          (this.isEndless
            ? this.config.onGameOver(msg, { score: this.state.score })
            : this.config.onGameOver(msg)),
        TUNING.pacing.loseDelayMs,
      );
    }
  }

  finish(callback, delayMs) {
    this.state.isRunning = false;
    this.stopLoop();
    this.endTimeoutId = setTimeout(() => {
      this.endTimeoutId = null;
      callback();
    }, delayMs);
  }

  // --- View ---

  zoneOf(pan) {
    if (pan.phase === 'empty' || pan.phase === 'burnt') return pan.phase;
    const goldenFrom = this.config.goldenFrom ?? 0.6;
    return pan.progress < goldenFrom ? 'raw' : 'golden';
  }

  _spriteFor(pan, zone) {
    if (zone === 'empty') return '';
    if (zone === 'burnt') return ASSETS.burnt;
    if (pan.phase === 'side1') {
      if (zone === 'raw') return ASSETS.batter;
      return pan.isBlueberry ? ASSETS.blueberry : ASSETS.golden;
    }
    // side2
    if (pan.isBlueberry) return ASSETS.blueberry;
    return zone === 'golden' ? ASSETS.perfect : ASSETS.golden;
  }

  paintPan(pan, effect) {
    const zone = this.zoneOf(pan);
    pan.el.dataset.zone = zone;
    pan.el.dataset.side = pan.phase === 'side2' ? '2' : '1';
    pan.el.dataset.special = pan.isBlueberry ? 'blueberry' : '';
    pan.el.style.setProperty('--progress', pan.progress.toFixed(3));
    pan.el.setAttribute(
      'aria-label',
      {
        empty: 'מחבת ריקה',
        raw: 'פנקייק מתבשל',
        golden: pan.phase === 'side1' ? 'זהוב — להפוך' : 'זהוב — להגיש',
        burnt: 'פנקייק שרוף',
      }[zone],
    );

    const nextSrc = this._spriteFor(pan, zone);
    if (pan.cakeImgEl && nextSrc && pan.cakeImgEl.dataset.cakeAsset !== nextSrc) {
      pan.cakeImgEl.src = nextSrc;
      pan.cakeImgEl.dataset.cakeAsset = nextSrc;
    }

    if (effect && pan.cakeEl) {
      pan.cakeEl.classList.remove(
        'pancake-cake--pour',
        'pancake-cake--flip',
        'pancake-cake--serve',
      );
      void pan.cakeEl.offsetWidth;
      pan.cakeEl.classList.add(`pancake-cake--${effect}`);
    }
  }

  showToast(text, pan, kind) {
    if (!this.toastEl || !this.shellEl) return;
    this.toastEl.textContent = text;
    this.toastEl.className = `pancake-toast pancake-toast--${kind} pancake-toast--show`;
    const panRect = pan.el.getBoundingClientRect();
    const gameRect = this.shellEl.getBoundingClientRect();
    this.toastEl.style.left = `${panRect.left - gameRect.left + panRect.width / 2}px`;
    this.toastEl.style.top = `${panRect.top - gameRect.top}px`;
    clearTimeout(this.toastTimeoutId);
    this.toastTimeoutId = setTimeout(() => {
      if (this.toastEl) this.toastEl.classList.remove('pancake-toast--show');
    }, 750);
  }

  _showBanner(text) {
    if (!this.bannerEl) return;
    this.bannerEl.textContent = text;
    this.bannerEl.classList.add('pancake-banner--show');
    clearTimeout(this.bannerTimeoutId);
    this.bannerTimeoutId = setTimeout(() => {
      if (this.bannerEl) this.bannerEl.classList.remove('pancake-banner--show');
    }, 2000);
  }

  _renderStrikes() {
    if (!this.strikesWrapEl) return;
    this.strikesWrapEl.innerHTML = Array.from({ length: this.config.maxStrikes })
      .map(() => '<span class="pancake-strike-pip" aria-hidden="true"></span>')
      .join('');
    this.strikePipsEls = Array.from(this.strikesWrapEl.querySelectorAll('.pancake-strike-pip'));
  }

  _updateCounterHud() {
    if (this.servedEl) {
      this.servedEl.textContent = String(this.isEndless ? this.state.score : this.state.served);
    }
    if (this.targetEl) {
      this.targetEl.textContent = this.isEndless ? '∞' : String(this.config.toServe);
    }
  }

  _updateStreakHud() {
    if (!this.streakEl) return;
    const mult = this._multiplier();
    if (this.isEndless && mult > 1) {
      this.streakEl.textContent = `×${mult}`;
      this.streakEl.hidden = false;
    } else {
      this.streakEl.hidden = true;
    }
  }

  render() {
    this.container.innerHTML = `
      <style>${START_OVERLAY_STYLES}\n${styles}</style>
      <div class="pancake-game" dir="rtl">
        <div class="pancake-hud">
          <div class="pancake-strikes" aria-label="פספוסים"></div>
          <div class="pancake-counter-group">
            <span class="pancake-streak" hidden>×2</span>
            <span class="pancake-counter" dir="ltr" aria-label="פנקייקים שהוגשו">
              ${STACK_SVG}<span id="pancake-served">0</span><span class="pancake-counter-sep">/</span><span id="pancake-target">${this.isEndless ? '∞' : this.config.toServe}</span>
            </span>
          </div>
        </div>
        <div class="pancake-banner" aria-live="polite"></div>
        <div class="pancake-stove"></div>
        <div class="pancake-legend" aria-hidden="true">
          <span class="pancake-legend-item pancake-legend-item--raw">בלילה</span>
          <span class="pancake-legend-item pancake-legend-item--golden">זהוב — הקישו!</span>
          <span class="pancake-legend-item pancake-legend-item--burnt">שרוף</span>
        </div>
        <div class="pancake-toast" aria-live="polite"></div>
        <div class="pancake-pause-curtain" aria-hidden="true">מושהה</div>
      </div>
    `;
  }

  destroy() {
    this.state.isRunning = false;
    this.state.isPaused = false;
    this.stopLoop();
    clearTimeout(this.endTimeoutId);
    clearTimeout(this.toastTimeoutId);
    clearTimeout(this.bannerTimeoutId);
    this.endTimeoutId = null;
    this.toastTimeoutId = null;
    this.bannerTimeoutId = null;
    if (this.stoveEl) this.stoveEl.removeEventListener('click', this._onStoveClick);
    if (this.removeStartOverlay) {
      this.removeStartOverlay();
      this.removeStartOverlay = null;
    }
    this.state.pans = [];
    this.shellEl = null;
    this.stoveEl = null;
    this.servedEl = null;
    this.targetEl = null;
    this.streakEl = null;
    this.strikesWrapEl = null;
    this.toastEl = null;
    this.bannerEl = null;
    this.strikePipsEls = [];
    this.container.innerHTML = '';
  }
}
