import styles from './garden_harvest.css?inline';
import { START_OVERLAY_STYLES, formatDurationMs, showStartOverlay } from './game_start_overlay.js';
import { playGameSound } from './game_audio.js';

// Whack-a-mole in a lush vegetable bed: gouache produce pops out of nine soil
// mounds. Tap vegetables before they sink back — catch rare golden carrots for
// +3! Worms pop up too — tapping a worm is a strike. All timing runs in one
// rAF loop on elapsed time so pause() freezes the bed cleanly.

const VEGGIES = [
  {
    key: 'broccoli',
    he: 'ברוקולי',
    asset: new URL('./assets/garden/broccoli.png', import.meta.url).href,
  },
  {
    key: 'radish',
    he: 'צנונית',
    asset: new URL('./assets/garden/radish.png', import.meta.url).href,
  },
  { key: 'corn', he: 'תירס', asset: new URL('./assets/garden/corn.png', import.meta.url).href },
  { key: 'onion', he: 'בצל', asset: new URL('./assets/garden/onion.png', import.meta.url).href },
  {
    key: 'potato',
    he: 'תפוח אדמה',
    asset: new URL('./assets/garden/potato.png', import.meta.url).href,
  },
];

const GOLDEN_CARROT = {
  key: 'golden_carrot',
  he: 'גזר זהב',
  asset: new URL('./assets/garden/golden_carrot.png', import.meta.url).href,
};

const WORM = {
  key: 'worm',
  he: 'תולעת',
  asset: new URL('./assets/garden/worm.png', import.meta.url).href,
};

const TILE_ASSET = new URL('./assets/tiles/garden.png', import.meta.url).href;
const SOIL_BACK_ASSET = new URL('./assets/garden/soil_back.png', import.meta.url).href;
const SOIL_FRONT_ASSET = new URL('./assets/garden/soil_front.png', import.meta.url).href;

const BASKET_SVG = `<svg class="garden-basket-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 11l3-6m11 6l-3-6"/><path d="M3 11h18l-1.8 8.2a2 2 0 0 1-2 1.8H6.8a2 2 0 0 1-2-1.8L3 11z"/><path d="M9 15v2m3-2v2m3-2v2"/></svg>`;

const DIFFICULTY_PRESETS = {
  easy: {
    toHarvest: 15,
    maxStrikes: 4,
    baseUpSec: 1.9,
    upPerHarvestSec: 0.03,
    minUpSec: 1.2,
    baseGapSec: 1.0,
    gapPerHarvestSec: 0.02,
    minGapSec: 0.58,
    maxUp: 3,
    wormChance: 0.18,
    goldenChance: 0.09,
    endless: false,
  },
  medium: {
    toHarvest: 22,
    maxStrikes: 3,
    baseUpSec: 1.6,
    upPerHarvestSec: 0.03,
    minUpSec: 0.9,
    baseGapSec: 0.9,
    gapPerHarvestSec: 0.02,
    minGapSec: 0.48,
    maxUp: 3,
    wormChance: 0.24,
    goldenChance: 0.08,
    endless: false,
  },
  hard: {
    toHarvest: 32,
    maxStrikes: 2,
    baseUpSec: 1.25,
    upPerHarvestSec: 0.022,
    minUpSec: 0.65,
    baseGapSec: 0.72,
    gapPerHarvestSec: 0.016,
    minGapSec: 0.36,
    maxUp: 4,
    wormChance: 0.3,
    goldenChance: 0.08,
    endless: false,
  },
  endless: {
    toHarvest: Infinity,
    maxStrikes: 3,
    baseUpSec: 1.55,
    upPerHarvestSec: 0.015,
    minUpSec: 0.55,
    baseGapSec: 0.85,
    gapPerHarvestSec: 0.012,
    minGapSec: 0.32,
    maxUp: 5,
    wormChance: 0.26,
    goldenChance: 0.09,
    endless: true,
  },
};

const TUNING = {
  holes: 9,
  firstPopSec: 0.4,
  maxFrameSec: 0.1,
  goldenUpFactor: 0.78,
  hitShowSec: 0.45,
  endDelayMs: 450,
};

let gardenIntroPending = true;

export class GardenHarvestGame {
  static resetSession() {
    gardenIntroPending = true;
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
      this.config.toHarvest = Infinity;
    }

    this.state = {
      holes: [],
      harvested: 0,
      score: 0,
      streak: 0,
      strikes: 0,
      nextPopIn: TUNING.firstPopSec,
      isRunning: false,
      isPaused: false,
    };

    this.shellEl = null;
    this.bedEl = null;
    this.harvestedEl = null;
    this.targetEl = null;
    this.streakEl = null;
    this.strikesWrapEl = null;
    this.strikePipsEls = [];
    this.statusEl = null;
    this.removeStartOverlay = null;
    this.rafId = null;
    this.lastTs = null;
    this.endTimeoutId = null;
    this.firstInteractionFired = false;

    this._loop = this.loop.bind(this);
    this._onBedClick = this.onBedClick.bind(this);
  }

  _applyDifficulty(nextDifficulty) {
    const preset = DIFFICULTY_PRESETS[nextDifficulty] || DIFFICULTY_PRESETS.medium;
    this.difficulty = nextDifficulty;
    this.isEndless = Boolean(preset.endless || nextDifficulty === 'endless');
    Object.assign(this.config, preset, {
      difficulty: nextDifficulty,
      toHarvest: this.isEndless ? Infinity : preset.toHarvest,
    });
    this._renderStrikes();
    this._updateCounterHud();
  }

  start() {
    this.render();
    this.shellEl = this.container.querySelector('.garden-game');
    this.bedEl = this.container.querySelector('.garden-bed');
    this.harvestedEl = this.container.querySelector('#garden-harvested');
    this.targetEl = this.container.querySelector('#garden-target');
    this.streakEl = this.container.querySelector('.garden-streak');
    this.strikesWrapEl = this.container.querySelector('.garden-strikes');
    this.statusEl = this.container.querySelector('.garden-status');
    this._renderStrikes();
    this._updateCounterHud();

    this.state.holes = Array.from(this.container.querySelectorAll('.garden-hole')).map((el) => ({
      el,
      itemEl: el.querySelector('.garden-item'),
      imgEl: el.querySelector('.garden-item-img'),
      state: 'empty', // empty | up | hit | gone
      kind: null, // veg | golden | worm
      timer: 0,
    }));
    this.bedEl.addEventListener('click', this._onBedClick);

    if (gardenIntroPending) {
      gardenIntroPending = false;
      const progress = this.config.progress || null;
      const instructions = this.isEndless
        ? 'קטפו ירקות וצרו רצפים למכפילי ניקוד (×2, ×3)! גזר זהב שווה +3. אל תגעו בתולעים!'
        : 'ירקות קופצים מהאדמה — הקישו עליהם לפני שהם שוקעים. גזר זהב שווה +3! היזהרו מתולעים.';

      this.removeStartOverlay = showStartOverlay(this.shellEl, {
        emoji: '',
        title: 'קציר בגינה',
        instructions,
        difficulties: this.config.difficultyOptions || undefined,
        selectedDifficulty: this.difficulty,
        stars: progress ? progress.stars : undefined,
        getBestLabel: (diffKey) => {
          const tier = progress?.tiers?.[diffKey];
          if (!tier) return '';
          if (diffKey === 'endless' && typeof tier.bestScore === 'number') {
            return `שיא קציר: ${tier.bestScore} נק׳`;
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
        emojiEl.innerHTML = `<img class="garden-start-img" src="${TILE_ASSET}" alt="" />`;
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
    if (!this.state.isPaused) this.startLoop();
  }

  // --- Pause / Resume ---

  pause() {
    this.state.isPaused = true;
    this.stopLoop();
    if (this.shellEl) this.shellEl.classList.add('is-paused');
  }

  resume() {
    this.state.isPaused = false;
    if (this.shellEl) this.shellEl.classList.remove('is-paused');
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

  loop(ts) {
    this.rafId = null;
    if (!this.state.isRunning || this.state.isPaused) return;
    const dt = this.lastTs === null ? 0 : Math.min(TUNING.maxFrameSec, (ts - this.lastTs) / 1000);
    this.lastTs = ts;

    for (const hole of this.state.holes) {
      if (hole.state === 'empty') continue;
      hole.timer -= dt;
      if (hole.timer > 0) continue;
      if (hole.state === 'up') {
        if (hole.kind === 'golden') {
          this.state.streak = 0;
          this._updateStreakHud();
        }
        // Sank back unpicked — no strike penalty; only worms cost strikes.
        this.sink(hole, hole.kind === 'worm' ? 'gone' : 'missed');
      } else {
        this.clearHole(hole);
      }
    }

    this.state.nextPopIn -= dt;
    if (this.state.nextPopIn <= 0) {
      this.pop();
      this.state.nextPopIn = this.gapSec();
    }
    this.rafId = requestAnimationFrame(this._loop);
  }

  upSec() {
    const base = this.config.baseUpSec ?? 1.6;
    const per = this.config.upPerHarvestSec ?? 0.03;
    const min = this.config.minUpSec ?? 0.9;
    return Math.max(min, base - this.state.harvested * per);
  }

  gapSec() {
    const base = this.config.baseGapSec ?? 0.9;
    const per = this.config.gapPerHarvestSec ?? 0.02;
    const min = this.config.minGapSec ?? 0.48;
    return Math.max(min, base - this.state.harvested * per);
  }

  _multiplier() {
    if (!this.isEndless) return 1;
    if (this.state.streak >= 12) return 3;
    if (this.state.streak >= 6) return 2;
    return 1;
  }

  pop() {
    const maxUp = this.config.maxUp ?? 3;
    const up = this.state.holes.filter((h) => h.state !== 'empty').length;
    if (up >= maxUp) return;
    const free = this.state.holes.filter((h) => h.state === 'empty');
    if (!free.length) return;

    const hole = free[Math.floor(Math.random() * free.length)];
    const roll = Math.random();
    const wormChance = this.config.wormChance ?? 0.24;
    const goldenChance = this.config.goldenChance ?? 0.08;

    let item;
    let kind;
    let duration = this.upSec();

    if (roll < wormChance) {
      kind = 'worm';
      item = WORM;
    } else if (roll < wormChance + goldenChance) {
      kind = 'golden';
      item = GOLDEN_CARROT;
      duration = Math.max(0.48, duration * TUNING.goldenUpFactor);
    } else {
      kind = 'veg';
      item = VEGGIES[Math.floor(Math.random() * VEGGIES.length)];
    }

    hole.kind = kind;
    hole.state = 'up';
    hole.timer = duration;
    hole.imgEl.src = item.asset;
    hole.el.setAttribute('aria-label', item.he);
    hole.el.dataset.kind = kind;
    hole.el.dataset.state = 'up';
    delete hole.el.dataset.popLabel;
  }

  sink(hole, visual) {
    hole.state = 'gone';
    hole.timer = TUNING.hitShowSec;
    hole.el.dataset.state = visual;
  }

  clearHole(hole) {
    hole.state = 'empty';
    hole.kind = null;
    hole.el.dataset.state = 'empty';
    delete hole.el.dataset.kind;
    delete hole.el.dataset.popLabel;
    hole.el.setAttribute('aria-label', 'גומה ריקה');
  }

  // --- Input ---

  onBedClick(e) {
    const holeEl = e.target.closest('.garden-hole');
    if (!holeEl || !this.state.isRunning || this.state.isPaused) return;
    const hole = this.state.holes.find((h) => h.el === holeEl);
    if (!hole || hole.state !== 'up') return;

    if (hole.kind === 'worm') {
      playGameSound('error');
      this.state.streak = 0;
      this._updateStreakHud();
      this.sink(hole, 'bitten');
      this.addStrike('אוי, תולעת!');
      return;
    }

    const isGolden = hole.kind === 'golden';
    const baseVal = isGolden ? 3 : 1;
    this.state.streak += 1;
    const mult = this._multiplier();
    const pts = baseVal * mult;

    hole.state = 'hit';
    hole.timer = TUNING.hitShowSec;
    hole.el.dataset.popLabel = isGolden ? `+${pts} ★` : mult > 1 ? `+${pts}` : '+1';
    hole.el.dataset.state = 'hit';

    playGameSound(isGolden ? 'golden' : 'pop');
    if (isGolden) this.setStatus('גזר זהב! +3');

    this.state.harvested += baseVal;
    this.state.score += pts;
    this._updateCounterHud();
    this._updateStreakHud();

    if (!this.isEndless && this.state.harvested >= this.config.toHarvest) {
      this.finish(() => this.config.onComplete && this.config.onComplete());
    }
  }

  addStrike(text) {
    this.state.strikes += 1;
    const pip = this.strikePipsEls[this.state.strikes - 1];
    if (pip) pip.classList.add('garden-strike-pip--filled');
    this.setStatus(text);
    if (this.state.strikes >= this.config.maxStrikes) {
      const msg = this.isEndless
        ? `סיום העונה! קטפתם ${this.state.score} נקודות`
        : 'הגינה נשארה בלי קציר!';
      this.finish(
        () =>
          this.config.onGameOver &&
          (this.isEndless
            ? this.config.onGameOver(msg, { score: this.state.score })
            : this.config.onGameOver(msg)),
      );
    }
  }

  finish(callback) {
    this.state.isRunning = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    this.endTimeoutId = setTimeout(() => {
      this.endTimeoutId = null;
      callback();
    }, TUNING.endDelayMs);
  }

  setStatus(text) {
    if (!this.statusEl) return;
    this.statusEl.textContent = text;
    this.statusEl.classList.remove('garden-status--flash');
    void this.statusEl.offsetWidth;
    this.statusEl.classList.add('garden-status--flash');
  }

  _renderStrikes() {
    if (!this.strikesWrapEl) return;
    const pips = Array.from({ length: this.config.maxStrikes })
      .map(() => '<span class="garden-strike-pip" aria-hidden="true"></span>')
      .join('');
    this.strikesWrapEl.innerHTML = pips;
    this.strikePipsEls = Array.from(this.strikesWrapEl.querySelectorAll('.garden-strike-pip'));
  }

  _updateCounterHud() {
    if (this.harvestedEl) {
      this.harvestedEl.textContent = String(
        this.isEndless ? this.state.score : this.state.harvested,
      );
    }
    if (this.targetEl) {
      this.targetEl.textContent = this.isEndless ? '∞' : String(this.config.toHarvest);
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
    const holes = Array.from({ length: TUNING.holes })
      .map(
        (_, i) => `
          <button class="garden-hole" type="button" data-index="${i}" data-state="empty" aria-label="גומה ריקה">
            <img class="garden-soil garden-soil-back" src="${SOIL_BACK_ASSET}" alt="" draggable="false" aria-hidden="true" />
            <span class="garden-mask" aria-hidden="true">
              <span class="garden-item">
                <img class="garden-item-img" src="" alt="" draggable="false" />
              </span>
            </span>
            <img class="garden-soil garden-soil-front" src="${SOIL_FRONT_ASSET}" alt="" draggable="false" aria-hidden="true" />
          </button>
        `,
      )
      .join('');
    this.container.innerHTML = `
      <style>${START_OVERLAY_STYLES}\n${styles}</style>
      <div class="garden-game" dir="rtl">
        <div class="garden-hud">
          <div class="garden-strikes" aria-label="פספוסים"></div>
          <span class="garden-status" aria-live="polite"></span>
          <div class="garden-counter-group">
            <span class="garden-streak" hidden>×2</span>
            <span class="garden-counter" dir="ltr" aria-label="ירקות שנקטפו">
              ${BASKET_SVG}<span id="garden-harvested">0</span><span class="garden-counter-sep">/</span><span id="garden-target">${this.isEndless ? '∞' : this.config.toHarvest}</span>
            </span>
          </div>
        </div>
        <div class="garden-bed">${holes}</div>
        <div class="garden-pause-curtain" aria-hidden="true">מושהה</div>
      </div>
    `;
  }

  destroy() {
    this.state.isRunning = false;
    this.state.isPaused = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    clearTimeout(this.endTimeoutId);
    this.endTimeoutId = null;
    if (this.bedEl) this.bedEl.removeEventListener('click', this._onBedClick);
    if (this.removeStartOverlay) {
      this.removeStartOverlay();
      this.removeStartOverlay = null;
    }
    this.state.holes = [];
    this.shellEl = null;
    this.bedEl = null;
    this.harvestedEl = null;
    this.targetEl = null;
    this.streakEl = null;
    this.strikesWrapEl = null;
    this.statusEl = null;
    this.strikePipsEls = [];
    this.container.innerHTML = '';
  }
}
