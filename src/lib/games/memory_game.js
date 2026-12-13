import styles from './memory_game.css?inline';
import { START_OVERLAY_STYLES, formatDurationMs, showStartOverlay } from './game_start_overlay.js';

const DISH_DECK = [
  { id: 'croissant', asset: './assets/memory/croissant.png' },
  { id: 'ramen', asset: './assets/memory/ramen.png' },
  { id: 'cupcake', asset: './assets/memory/cupcake.png' },
  { id: 'avocado', asset: './assets/memory/avocado.png' },
  { id: 'pretzel', asset: './assets/memory/pretzel.png' },
  { id: 'coffee', asset: './assets/memory/coffee.png' },
  { id: 'burger', asset: './assets/tiles/burger.png' },
  { id: 'pizza', asset: './assets/tiles/pizza.png' },
  { id: 'strawberry', asset: './assets/knife/strawberry.png' },
  { id: 'watermelon', asset: './assets/knife/watermelon.png' },
  { id: 'pineapple', asset: './assets/knife/pineapple.png' },
  { id: 'fried_egg', asset: './assets/burger/fried_egg.png' },
];

const DIFFICULTY_PRESETS = {
  easy: { rows: 2, mismatchDelayMs: 950, peekMs: 1200, endless: false },
  medium: { rows: 3, mismatchDelayMs: 850, peekMs: 0, endless: false },
  hard: { rows: 4, mismatchDelayMs: 650, peekMs: 0, endless: false },
  endless: { rows: 2, mismatchDelayMs: 780, peekMs: 900, maxHearts: 5, endless: true },
};

const ENDLESS_ROW_PROGRESSION = [2, 3, 4, 5]; // 4, 6, 8, 10 pairs

let memoryIntroPending = true;

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export class CookingMemoryGame {
  static resetSession() {
    memoryIntroPending = true;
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
    this.flippedCards = [];
    this.matchedPairs = 0;
    this.totalPairsThisBoard = 0;
    this.totalPairsMatched = 0;
    this.endlessBoardIndex = 0;
    this.hearts = this.config.maxHearts || 5;
    this.maxHearts = this.config.maxHearts || 5;
    this.moves = 0;
    this.streak = 0;
    this.isLocked = false;
    this.isRunning = false;
    this.isPaused = false;
    this.firstInteractionFired = false;

    this._pendingTimers = new Set();
    this._removeStartOverlay = null;
  }

  _schedule(fn, ms) {
    const id = setTimeout(() => {
      this._pendingTimers.delete(id);
      fn();
    }, ms);
    this._pendingTimers.add(id);
    return id;
  }

  _clearTimers() {
    for (const id of this._pendingTimers) clearTimeout(id);
    this._pendingTimers.clear();
  }

  _applyDifficulty(nextDifficulty) {
    this.difficulty = nextDifficulty;
    const preset = DIFFICULTY_PRESETS[nextDifficulty] || DIFFICULTY_PRESETS.medium;
    Object.assign(this.config, preset, { difficulty: nextDifficulty });
    this.isEndless = Boolean(preset.endless || nextDifficulty === 'endless');
    this.hearts = preset.maxHearts || 5;
    this.maxHearts = preset.maxHearts || 5;
    this._buildBoard();
  }

  start() {
    this._clearTimers();
    this.matchedPairs = 0;
    this.totalPairsMatched = 0;
    this.endlessBoardIndex = 0;
    this.hearts = this.maxHearts;
    this.moves = 0;
    this.streak = 0;
    this.flippedCards = [];
    this.isLocked = false;
    this.isPaused = false;
    this.isRunning = false;

    this.renderShell();
    this._buildBoard();

    const shouldSkipIntro =
      Boolean(this.config.asyncReady) || Boolean(this.config.skipIntro) || !memoryIntroPending;

    if (shouldSkipIntro) {
      this._beginPlay();
      return;
    }

    memoryIntroPending = false;
    const tileUrl = new URL('./assets/tiles/memory.png', import.meta.url).href;
    const progress = this.config.progress || null;
    const instructions = this.isEndless
      ? 'מצאו זוגות והתקדמו ללוחות גדולים יותר! יש לכם 5 לבבות, וכל לוח שמסתיים מחזיר +2.'
      : 'הפכו קלפים ומצאו את כל זוגות המנות כמה שיותר מהר!';

    this._removeStartOverlay = showStartOverlay(this.shellEl, {
      emoji: '',
      title: 'משחק זיכרון',
      instructions,
      difficulties: this.config.difficultyOptions || undefined,
      selectedDifficulty: this.difficulty,
      stars: progress ? progress.stars : undefined,
      getBestLabel: (diffKey) => {
        const tier = progress?.tiers?.[diffKey];
        if (!tier) return '';
        if (diffKey === 'endless' && typeof tier.bestScore === 'number') {
          return `השיא שלך: ${tier.bestScore} זוגות`;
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
        this._beginPlay();
      },
    });

    const emojiEl = this.shellEl.querySelector('.game-start-emoji');
    if (emojiEl) {
      emojiEl.innerHTML = `<img class="memory-start-img" src="${tileUrl}" alt="" />`;
    }
  }

  _beginPlay() {
    this.isRunning = true;
    this.isPaused = false;
    this._renderHud();

    if (!this.firstInteractionFired && this.config.onInteraction) {
      this.firstInteractionFired = true;
      this.config.onInteraction();
    }

    this._runOpeningPeek();
  }

  _runOpeningPeek() {
    const peekMs = Number(this.config.peekMs) || 0;
    if (peekMs <= 0 || !this.boardEl) return;

    this.isLocked = true;
    const cards = Array.from(this.boardEl.querySelectorAll('.memory-card'));
    cards.forEach((c) => c.classList.add('flipped'));
    this._schedule(() => {
      cards.forEach((c) => c.classList.remove('flipped'));
      this.isLocked = false;
    }, peekMs);
  }

  pause() {
    if (!this.isRunning || this.isPaused) return;
    this.isPaused = true;
    if (this.shellEl) this.shellEl.classList.add('is-paused');
  }

  resume() {
    if (!this.isRunning || !this.isPaused) return;
    this.isPaused = false;
    if (this.shellEl) this.shellEl.classList.remove('is-paused');
  }

  renderShell() {
    this.container.innerHTML = `
      <style>${START_OVERLAY_STYLES}\n${styles}</style>
      <div class="memory-game-shell" dir="rtl">
        <div class="memory-hud" id="memory-hud"></div>
        <div class="memory-game-board" id="memory-board"></div>
        <div class="memory-pause-mask" aria-hidden="true">מושהה</div>
      </div>
    `;
    this.shellEl = this.container.querySelector('.memory-game-shell');
    this.hudEl = this.container.querySelector('#memory-hud');
    this.boardEl = this.container.querySelector('#memory-board');
  }

  _renderHud() {
    if (!this.hudEl) return;
    if (this.isEndless) {
      const heartsHtml = `<span class="memory-hearts" aria-label="${this.hearts} לבבות">${'♥'.repeat(this.hearts)}${'♡'.repeat(Math.max(0, this.maxHearts - this.hearts))}</span>`;
      this.hudEl.innerHTML = `
        <span class="memory-stat">זוגות: <strong>${this.totalPairsMatched}</strong></span>
        <span class="memory-stat">לוח ${this.endlessBoardIndex + 1}</span>
        ${heartsHtml}
      `;
      return;
    }

    this.hudEl.innerHTML = `
      <span class="memory-stat">זוגות: <strong>${this.matchedPairs}/${this.totalPairsThisBoard}</strong></span>
      <span class="memory-stat">מהלכים: <strong>${this.moves}</strong></span>
    `;
  }

  _currentRows() {
    if (this.isEndless) {
      const idx = Math.min(this.endlessBoardIndex, ENDLESS_ROW_PROGRESSION.length - 1);
      return ENDLESS_ROW_PROGRESSION[idx];
    }
    return this.config.rows || 3;
  }

  _buildBoard() {
    if (!this.boardEl) return;
    const rows = this._currentRows();
    const totalCards = rows * 4;
    const totalPairs = Math.min(DISH_DECK.length, Math.floor(totalCards / 2));

    this.matchedPairs = 0;
    this.totalPairsThisBoard = totalPairs;
    this.flippedCards = [];
    this.isLocked = false;

    const chosen = shuffleArray(DISH_DECK).slice(0, totalPairs);
    const deck = shuffleArray([...chosen, ...chosen]);

    this.boardEl.innerHTML = '';
    this.boardEl.style.gridTemplateRows = `repeat(${rows}, 1fr)`;
    this.boardEl.dataset.rows = String(rows);

    deck.forEach((dish) => {
      const imgUrl = new URL(dish.asset, import.meta.url).href;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'memory-card';
      card.dataset.dish = dish.id;
      // Preserve data-emoji alias for backwards-compatible test selectors
      card.dataset.emoji = dish.id;
      card.setAttribute('aria-label', 'קלף זיכרון');

      card.innerHTML = `
        <span class="memory-card-front">
          <img class="memory-card-img" src="${imgUrl}" alt="" draggable="false" />
        </span>
        <span class="memory-card-back" aria-hidden="true"></span>
      `;

      card.addEventListener('click', () => this.flipCard(card));
      this.boardEl.appendChild(card);
    });

    this._renderHud();
  }

  flipCard(card) {
    if (this.isPaused || this.isLocked) return;
    if (!this.firstInteractionFired && this.config.onInteraction) {
      this.firstInteractionFired = true;
      this.config.onInteraction();
    }
    if (!this.isRunning) this.isRunning = true;

    if (card === this.flippedCards[0]) return;
    if (card.classList.contains('flipped') || card.classList.contains('matched')) return;

    card.classList.add('flipped');
    this.flippedCards.push(card);
    if (typeof this.config.playSound === 'function') this.config.playSound('flip');

    if (this.flippedCards.length === 2) {
      this.moves += 1;
      this._renderHud();
      this.checkMatch();
    }
  }

  checkMatch() {
    this.isLocked = true;
    const [card1, card2] = this.flippedCards;
    const match = card1.dataset.dish === card2.dataset.dish;

    if (match) {
      this.handleMatch();
    } else {
      this.handleMismatch();
    }
  }

  handleMatch() {
    this.flippedCards.forEach((card) => {
      card.classList.add('matched');
      card.disabled = true;
    });
    this.flippedCards = [];
    this.isLocked = false;
    this.matchedPairs += 1;
    this.totalPairsMatched += 1;
    this.streak += 1;

    if (typeof this.config.playSound === 'function') {
      this.config.playSound(this.streak >= 2 ? 'ding' : 'pop');
    }

    this._renderHud();

    if (this.matchedPairs >= this.totalPairsThisBoard) {
      if (this.isEndless) {
        this.isLocked = true;
        this._schedule(() => {
          this.endlessBoardIndex += 1;
          this.hearts = Math.min(this.maxHearts, this.hearts + 2);
          this._buildBoard();
          this._runOpeningPeek();
        }, 550);
      } else {
        this.isRunning = false;
        const perfect = this.moves === this.totalPairsThisBoard;
        this._schedule(() => {
          if (this.config.onComplete) {
            this.config.onComplete({ score: this.totalPairsThisBoard, perfect });
          }
        }, 420);
      }
    }
  }

  handleMismatch() {
    this.streak = 0;
    if (typeof this.config.playSound === 'function') this.config.playSound('error');

    if (this.isEndless) {
      this.hearts = Math.max(0, this.hearts - 1);
      this._renderHud();
      if (this.hearts <= 0) {
        this.isRunning = false;
        this._schedule(() => {
          if (this.config.onGameOver) {
            this.config.onGameOver('נגמרו הלבבות! כל הכבוד על הריצה.', {
              score: this.totalPairsMatched,
            });
          }
        }, 550);
        return;
      }
    }

    const delay = this.config.mismatchDelayMs ?? 850;
    this._schedule(() => {
      this.flippedCards.forEach((card) => card.classList.remove('flipped'));
      this.flippedCards = [];
      this.isLocked = false;
    }, delay);
  }

  destroy() {
    this.isRunning = false;
    this.isPaused = false;
    this._clearTimers();
    if (this._removeStartOverlay) {
      this._removeStartOverlay();
      this._removeStartOverlay = null;
    }
    this.container.innerHTML = '';
  }
}
