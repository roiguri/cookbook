import styles from './chef_says.css?inline';
import { START_OVERLAY_STYLES, formatDurationMs, showStartOverlay } from './game_start_overlay.js';
import { playGameSound, playMusicalNote } from './game_audio.js';

// Simon-style culinary memory game: the chef plays a musical sequence of
// illustrated ingredients, and the player repeats it. Supports Easy (4 pads +
// 1 second-chance heart), Medium (4 pads), Hard (6 pads), and Endless (starts
// 4 pads and expands to 6 pads at round 6).

// Pad order is DOM order (grid is RTL, so index 0 sits top-right).
const INGREDIENTS = [
  {
    key: 'tomato',
    he: 'עגבנייה',
    freq: 523.25, // C5
    asset: new URL('./assets/chef_says/tomato.png', import.meta.url).href,
  },
  {
    key: 'cheese',
    he: 'גבינה',
    freq: 587.33, // D5
    asset: new URL('./assets/chef_says/cheese.png', import.meta.url).href,
  },
  {
    key: 'carrot',
    he: 'גזר',
    freq: 659.25, // E5
    asset: new URL('./assets/chef_says/carrot.png', import.meta.url).href,
  },
  {
    key: 'broccoli',
    he: 'ברוקולי',
    freq: 783.99, // G5
    asset: new URL('./assets/chef_says/broccoli.png', import.meta.url).href,
  },
  {
    key: 'eggplant',
    he: 'חציל',
    freq: 880.0, // A5
    asset: new URL('./assets/chef_says/eggplant.png', import.meta.url).href,
  },
  {
    key: 'mushroom',
    he: 'פטרייה',
    freq: 1046.5, // C6
    asset: new URL('./assets/chef_says/mushroom.png', import.meta.url).href,
  },
];

const TILE_ASSET = new URL('./assets/tiles/chef_says.png', import.meta.url).href;

const DIFFICULTY_PRESETS = {
  easy: {
    padCount: 4,
    roundsToWin: 6,
    baseOnMs: 620,
    onDecreasePerRoundMs: 35,
    minOnMs: 420,
    gapMs: 220,
    lives: 2,
    endless: false,
  },
  medium: {
    padCount: 4,
    roundsToWin: 10,
    baseOnMs: 540,
    onDecreasePerRoundMs: 28,
    minOnMs: 280,
    gapMs: 190,
    lives: 1,
    endless: false,
  },
  hard: {
    padCount: 6,
    roundsToWin: 12,
    baseOnMs: 460,
    onDecreasePerRoundMs: 22,
    minOnMs: 220,
    gapMs: 170,
    lives: 1,
    endless: false,
  },
  endless: {
    padCount: 4,
    expandToPadCount: 6,
    expandAtRound: 6,
    roundsToWin: Infinity,
    baseOnMs: 540,
    onDecreasePerRoundMs: 22,
    minOnMs: 200,
    gapMs: 170,
    lives: 1,
    endless: true,
  },
};

const PACING = {
  firstDelayMs: 600,
  inputFlashMs: 200,
  nextRoundDelayMs: 800,
  expandBannerDelayMs: 1100,
  retryDelayMs: 950,
  failRevealMs: 750,
  winDelayMs: 400,
};

// Module-level: the start card is an onboarding cue shown on fresh entry from
// the chooser (GameWrapper.create → resetSession) but not on "שחק שוב" restarts.
let chefSaysIntroPending = true;

export class ChefSaysGame {
  static resetSession() {
    chefSaysIntroPending = true;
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
      this.config.roundsToWin = Infinity;
    }

    this.state = {
      sequence: [],
      completedRounds: 0,
      inputIndex: 0,
      phase: 'idle', // idle | showing | input | between | retry | over
      padCount: preset.padCount,
      lives: preset.lives,
      maxLives: preset.lives,
      paused: false,
      pausedFromPhase: null,
    };

    this.shellEl = null;
    this.boardEl = null;
    this.padEls = [];
    this.roundEl = null;
    this.roundTargetEl = null;
    this.statusEl = null;
    this.dotsEl = null;
    this.livesEl = null;
    this.removeStartOverlay = null;
    this.timeouts = new Set();
    this.firstInteractionFired = false;

    this._onBoardClick = this.onBoardClick.bind(this);
  }

  _applyDifficulty(nextDifficulty) {
    const preset = DIFFICULTY_PRESETS[nextDifficulty] || DIFFICULTY_PRESETS.medium;
    this.difficulty = nextDifficulty;
    this.isEndless = Boolean(preset.endless || nextDifficulty === 'endless');
    Object.assign(this.config, preset, {
      difficulty: nextDifficulty,
      roundsToWin: this.isEndless ? Infinity : preset.roundsToWin,
    });
    this.state.padCount = preset.padCount;
    this.state.lives = preset.lives;
    this.state.maxLives = preset.lives;
    this._renderBoardPads();
    this.updateHud();
  }

  start() {
    this.render();
    this.shellEl = this.container.querySelector('.chef-game');
    this.boardEl = this.container.querySelector('.chef-board');
    this.roundEl = this.container.querySelector('#chef-round');
    this.roundTargetEl = this.container.querySelector('#chef-round-target');
    this.statusEl = this.container.querySelector('.chef-status');
    this.dotsEl = this.container.querySelector('.chef-dots');
    this.livesEl = this.container.querySelector('.chef-lives');
    this.boardEl.addEventListener('click', this._onBoardClick);

    this._renderBoardPads();
    this.updateHud();

    if (chefSaysIntroPending) {
      chefSaysIntroPending = false;
      const progress = this.config.progress || null;
      const instructions = this.isEndless
        ? 'זכרו את רצף המרכיבים והמנגינה! מסיבוב 6 נפתחים עוד מרכיבים. כמה רחוק תגיעו?'
        : 'השף יראה לכם רצף של מרכיבים. הקישו עליהם באותו הסדר — בכל סיבוב נוסף מרכיב חדש.';

      this.removeStartOverlay = showStartOverlay(this.shellEl, {
        emoji: '',
        title: 'השף אומר',
        instructions,
        difficulties: this.config.difficultyOptions || undefined,
        selectedDifficulty: this.difficulty,
        stars: progress ? progress.stars : undefined,
        getBestLabel: (diffKey) => {
          const tier = progress?.tiers?.[diffKey];
          if (!tier) return '';
          if (diffKey === 'endless' && typeof tier.bestScore === 'number') {
            return `רצף שיא: ${tier.bestScore} שלבים`;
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
        emojiEl.innerHTML = `<img class="chef-start-img" src="${TILE_ASSET}" alt="" />`;
      }
    } else {
      this.beginPlay();
    }
  }

  beginPlay() {
    if (!this.firstInteractionFired && this.config.onInteraction) {
      this.firstInteractionFired = true;
      this.config.onInteraction();
    }
    this.nextRound();
  }

  // --- Pause / Resume ---

  pause() {
    if (this.state.paused || this.state.phase === 'idle' || this.state.phase === 'over') return;
    this.state.paused = true;
    this.state.pausedFromPhase = this.state.phase;
    this.clearTimers();
    this.padEls.forEach((p) => p.classList.remove('chef-pad--lit'));
    if (this.shellEl) this.shellEl.classList.add('is-paused');
  }

  resume() {
    if (!this.state.paused || this.state.phase === 'over') return;
    this.state.paused = false;
    const prevPhase = this.state.pausedFromPhase;
    this.state.pausedFromPhase = null;
    if (this.shellEl) this.shellEl.classList.remove('is-paused');

    if (prevPhase === 'showing' || prevPhase === 'retry') {
      // Replay current sequence cleanly from step 1 so the player never misses a beat
      this.state.inputIndex = 0;
      this.playSequence();
    } else if (prevPhase === 'between') {
      this.later(() => this.nextRound(), 350);
    }
  }

  // --- Timers ---

  later(fn, ms) {
    const id = setTimeout(() => {
      this.timeouts.delete(id);
      if (this.state.paused) return;
      fn();
    }, ms);
    this.timeouts.add(id);
  }

  clearTimers() {
    for (const id of this.timeouts) clearTimeout(id);
    this.timeouts.clear();
  }

  // --- Rounds ---

  nextRound() {
    const nextRoundNum = this.state.sequence.length + 1;
    let expandedNow = false;

    if (
      this.isEndless &&
      this.config.expandAtRound &&
      this.config.expandToPadCount &&
      nextRoundNum === this.config.expandAtRound &&
      this.state.padCount < this.config.expandToPadCount
    ) {
      this.state.padCount = this.config.expandToPadCount;
      this._renderBoardPads();
      expandedNow = true;
    }

    this.state.sequence.push(Math.floor(Math.random() * this.state.padCount));
    this.state.inputIndex = 0;
    this.updateHud();
    this._renderDots();

    if (expandedNow) {
      this.setPhase('showing');
      this.setStatus('מרכיבים חדשים נוספו למטבח!');
      playGameSound('ding');
      this.later(() => this.playSequence(), PACING.expandBannerDelayMs);
    } else {
      this.playSequence();
    }
  }

  playSequence() {
    this.setPhase('showing');
    this.setStatus('השף מראה את המתכון…');
    this._renderDots();
    const round = this.state.sequence.length;
    const baseOnMs = this.config.baseOnMs ?? 540;
    const decMs = this.config.onDecreasePerRoundMs ?? 28;
    const minOnMs = this.config.minOnMs ?? 280;
    const gapMs = this.config.gapMs ?? 190;
    const onMs = Math.max(minOnMs, baseOnMs - (round - 1) * decMs);

    let t = PACING.firstDelayMs;
    this.state.sequence.forEach((padIndex) => {
      this.later(() => this.lightPad(padIndex, onMs, true), t);
      t += onMs + gapMs;
    });
    this.later(() => {
      this.setPhase('input');
      this.setStatus(`תורכם! ${round === 1 ? 'מרכיב אחד' : `${round} מרכיבים`}`);
      this._renderDots();
    }, t);
  }

  onBoardClick(e) {
    if (this.state.paused) return;
    const pad = e.target.closest('.chef-pad');
    if (!pad || this.state.phase !== 'input') return;
    const padIndex = Number(pad.dataset.index);

    const expected = this.state.sequence[this.state.inputIndex];
    if (padIndex !== expected) {
      this.handleMistake(padIndex, expected);
      return;
    }

    this.lightPad(padIndex, PACING.inputFlashMs, true);
    this.state.inputIndex += 1;
    this._renderDots();
    if (this.state.inputIndex < this.state.sequence.length) return;

    // Whole sequence repeated!
    this.state.completedRounds = this.state.sequence.length;
    playGameSound('ding');

    if (!this.isEndless && this.state.sequence.length >= this.config.roundsToWin) {
      this.setPhase('over');
      this.setStatus('המנה מושלמת!');
      this.later(() => {
        if (this.config.onComplete) this.config.onComplete();
      }, PACING.winDelayMs);
      return;
    }

    this.setPhase('between');
    this.setStatus('מצוין! עוד מרכיב…');
    this.later(() => this.nextRound(), PACING.nextRoundDelayMs);
  }

  handleMistake(pressedIndex, expectedIndex) {
    playGameSound('error');
    const pressedPad = this.padEls[pressedIndex];
    const expectedPad = this.padEls[expectedIndex];
    if (pressedPad) pressedPad.classList.add('chef-pad--wrong');
    if (expectedPad) expectedPad.classList.add('chef-pad--hint');

    if (this.state.lives > 1) {
      // Easy mode second-chance heart: replay the current sequence once
      this.state.lives -= 1;
      this.state.inputIndex = 0;
      this.setPhase('retry');
      this.setStatus('כמעט! השף מראה שוב…');
      this.updateHud();
      this.later(() => {
        if (pressedPad) pressedPad.classList.remove('chef-pad--wrong');
        if (expectedPad) expectedPad.classList.remove('chef-pad--hint');
        this.playSequence();
      }, PACING.retryDelayMs);
      return;
    }

    this.state.lives = 0;
    this.updateHud();
    this.setPhase('over');
    this.setStatus('אופס…');
    this.later(() => {
      if (this.config.onGameOver) {
        const expectedName = INGREDIENTS[expectedIndex]?.he || '';
        const msg = this.isEndless
          ? `טעות במתכון! השלמתם ${this.state.completedRounds} שלבים (היה צריך ${expectedName})`
          : `טעות במתכון! היה צריך ${expectedName}`;
        this.config.onGameOver(msg, { score: this.state.completedRounds });
      }
    }, PACING.failRevealMs);
  }

  // --- View helpers ---

  lightPad(padIndex, ms, withSound = false) {
    const pad = this.padEls[padIndex];
    if (!pad) return;
    if (pad.classList.contains('chef-pad--lit')) {
      pad.classList.remove('chef-pad--lit');
      void pad.offsetWidth;
    }
    pad.classList.add('chef-pad--lit');
    if (withSound) {
      const ing = INGREDIENTS[padIndex];
      if (ing) playMusicalNote(ing.freq, Math.max(0.16, Math.min(0.32, ms / 1000)));
    }
    this.later(() => pad.classList.remove('chef-pad--lit'), ms);
  }

  setPhase(phase) {
    this.state.phase = phase;
    if (this.boardEl) this.boardEl.dataset.phase = phase;
  }

  setStatus(text) {
    if (this.statusEl) this.statusEl.textContent = text;
  }

  updateHud() {
    if (this.roundEl) {
      this.roundEl.textContent = String(this.state.sequence.length);
    }
    if (this.roundTargetEl) {
      this.roundTargetEl.textContent = this.isEndless ? '∞' : String(this.config.roundsToWin);
    }
    if (this.livesEl) {
      if (this.state.maxLives > 1) {
        this.livesEl.hidden = false;
        const hearts = [];
        for (let i = 0; i < this.state.maxLives; i += 1) {
          hearts.push(
            `<span class="chef-heart ${i < this.state.lives ? 'chef-heart--full' : 'chef-heart--empty'}" aria-hidden="true">♥</span>`,
          );
        }
        this.livesEl.innerHTML = hearts.join('');
      } else {
        this.livesEl.hidden = true;
        this.livesEl.innerHTML = '';
      }
    }
  }

  _renderDots() {
    if (!this.dotsEl) return;
    const total = this.state.sequence.length;
    if (total === 0) {
      this.dotsEl.innerHTML = '';
      return;
    }
    const maxDots = Math.min(total, 14);
    const doneCount =
      this.state.phase === 'input'
        ? Math.min(this.state.inputIndex, maxDots)
        : this.state.phase === 'between' || this.state.phase === 'over'
          ? maxDots
          : 0;
    const dots = [];
    for (let i = 0; i < maxDots; i += 1) {
      dots.push(`<span class="chef-dot ${i < doneCount ? 'chef-dot--done' : ''}"></span>`);
    }
    this.dotsEl.innerHTML = dots.join('');
  }

  _renderBoardPads() {
    if (!this.boardEl) return;
    const active = INGREDIENTS.slice(0, this.state.padCount);
    this.boardEl.classList.toggle('chef-board--6', active.length > 4);
    this.boardEl.innerHTML = active
      .map(
        (ing, i) => `
          <button class="chef-pad chef-pad--${ing.key}" type="button" data-index="${i}" aria-label="${ing.he}">
            <img class="chef-pad-img" src="${ing.asset}" alt="" draggable="false" />
            <span class="chef-pad-label">${ing.he}</span>
          </button>
        `,
      )
      .join('');
    this.padEls = Array.from(this.boardEl.querySelectorAll('.chef-pad'));
  }

  render() {
    this.container.innerHTML = `
      <style>${START_OVERLAY_STYLES}\n${styles}</style>
      <div class="chef-game" dir="rtl">
        <div class="chef-hud">
          <div class="chef-hud-main">
            <span class="chef-status" aria-live="polite"></span>
            <div class="chef-hud-meta">
              <span class="chef-lives" hidden aria-label="חיים"></span>
              <span class="chef-round" dir="ltr" aria-label="סיבוב">
                <span id="chef-round">0</span><span class="chef-round-sep">/</span><span id="chef-round-target">${this.isEndless ? '∞' : this.config.roundsToWin}</span>
              </span>
            </div>
          </div>
          <div class="chef-dots" aria-hidden="true"></div>
        </div>
        <div class="chef-board" data-phase="idle"></div>
        <div class="chef-pause-curtain" aria-hidden="true">מושהה</div>
      </div>
    `;
  }

  destroy() {
    this.clearTimers();
    this.state.phase = 'over';
    this.state.paused = false;
    if (this.boardEl) this.boardEl.removeEventListener('click', this._onBoardClick);
    if (this.removeStartOverlay) {
      this.removeStartOverlay();
      this.removeStartOverlay = null;
    }
    this.shellEl = null;
    this.boardEl = null;
    this.padEls = [];
    this.roundEl = null;
    this.roundTargetEl = null;
    this.statusEl = null;
    this.dotsEl = null;
    this.livesEl = null;
    this.container.innerHTML = '';
  }
}
