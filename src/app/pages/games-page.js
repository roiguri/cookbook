import { AppConfig } from '../../js/config/app-config.js';
import '../../styles/pages/games-spa.css';
import '../../lib/games/game_wrapper.css';
import '../../lib/games/memory_game.css';
import '../../lib/games/burger_stacker.css';
import '../../lib/games/knife_skills.css';
import '../../lib/games/game_start_overlay.css';
import '../../lib/games/chef_says.css';
import '../../lib/games/pancake_flip.css';
import '../../lib/games/garden_harvest.css';
import '../../lib/games/layer_cake.css';
import '../../lib/utilities/modal/modal.js';

// Phone-sized viewport — matches the modal's fullscreen-mobile activation.
// Includes both portrait (narrow width) and landscape (short height) so a
// landscape phone still goes through the modal path instead of falling back
// to the desktop inline view.
const MOBILE_QUERY = '(max-width: 768px), (max-height: 500px)';

export default {
  async render() {
    const response = await fetch(new URL('./games-page.html', import.meta.url));
    if (!response.ok) {
      throw new Error(`Failed to load games page template: ${response.status}`);
    }
    return await response.text();
  },

  async mount() {
    const [{ GameWrapper }, { gameProgressStore }, { renderStarsSvg }, { formatDurationMs }] =
      await Promise.all([
        import('../../lib/games/game_wrapper.js'),
        import('../../lib/games/game_progress.js'),
        import('../../lib/games/game_icons.js'),
        import('../../lib/games/game_start_overlay.js'),
      ]);
    this._GameWrapper = GameWrapper;
    this._gameProgressStore = gameProgressStore;
    this._renderStarsSvg = renderStarsSvg;
    this._formatDurationMs = formatDurationMs;

    const chooser = document.getElementById('games-page-chooser');
    const gameView = document.getElementById('games-page-game-view');
    const backBtn = document.getElementById('games-page-back');
    if (!chooser || !gameView || !backBtn) return;

    this._chooser = chooser;
    this._gameView = gameView;

    this._renderChooserTiles();
    this._unsubProgress = gameProgressStore.subscribe(() => this._renderChooserTiles());

    this._onChooserClick = (event) => {
      const card = event.target.closest('.games-page-card');
      if (!card) return;
      this._startGame(card.dataset.gameKey);
    };
    chooser.addEventListener('click', this._onChooserClick);

    this._onBackClick = () => this._returnToChooser();
    backBtn.addEventListener('click', this._onBackClick);

    // Modal lifecycle: on mobile we host the game inside <custom-modal>.
    // modal-closed (X / Escape / backdrop click) tears down the active game.
    this._modal = document.getElementById('games-page-modal');
    if (this._modal) {
      this._onModalClosed = () => this._destroyWrapper();
      this._modal.addEventListener('modal-closed', this._onModalClosed);
    }
  },

  async unmount() {
    this._destroyWrapper();
    if (typeof this._unsubProgress === 'function') {
      this._unsubProgress();
      this._unsubProgress = null;
    }
    if (this._chooser && this._onChooserClick) {
      this._chooser.removeEventListener('click', this._onChooserClick);
    }
    const backBtn = document.getElementById('games-page-back');
    if (backBtn && this._onBackClick) {
      backBtn.removeEventListener('click', this._onBackClick);
    }
    if (this._modal && this._onModalClosed) {
      this._modal.removeEventListener('modal-closed', this._onModalClosed);
    }
    this._chooser = null;
    this._gameView = null;
    this._modal = null;
    this._GameWrapper = null;
    this._gameProgressStore = null;
  },

  _renderChooserTiles() {
    if (!this._chooser || !this._GameWrapper || !this._gameProgressStore) return;
    const store = this._gameProgressStore;
    const renderStars = this._renderStarsSvg;
    const fmt = this._formatDurationMs;

    this._chooser.innerHTML = this._GameWrapper
      .list()
      .map((g, i) => {
        const prog = store.getGameProgress(g.key);
        const endlessScore = prog.tiers?.endless?.bestScore;
        let bestText = '';
        if (typeof endlessScore === 'number') {
          bestText = `אינסופי: ${endlessScore}`;
        } else if (typeof prog.bestTimeMs === 'number') {
          bestText = `שיא: ${fmt(prog.bestTimeMs)}`;
        } else if (typeof prog.bestScore === 'number') {
          bestText = `שיא: ${prog.bestScore}`;
        }

        const artHtml = g.tileImage
          ? `<img class="games-page-card-img" src="${g.tileImage}" alt="" loading="lazy" />`
          : `<span class="games-page-card-icon" aria-hidden="true">${g.icon}</span>`;

        return `
          <button class="games-page-card" type="button" data-game-key="${g.key}" style="--card-i: ${i};">
            <span class="games-page-card-art">${artHtml}</span>
            <span class="games-page-card-name">${g.name}</span>
            <span class="games-page-card-desc">${g.description}</span>
            <span class="games-page-card-meta">
              <span class="games-page-card-stars" data-stars="${prog.stars}" aria-label="${prog.stars} מתוך 3 כוכבים">${renderStars(prog.stars)}</span>
              ${bestText ? `<span class="games-page-card-best">${bestText}</span>` : ''}
            </span>
          </button>
        `;
      })
      .join('');
  },

  _isMobile() {
    return window.matchMedia(MOBILE_QUERY).matches;
  },

  _startGame(key) {
    if (!this._GameWrapper) return;
    this._destroyWrapper();

    if (this._isMobile() && this._modal) {
      const container = document.getElementById('games-page-modal-container');
      if (!container) return;
      this._wrapper = this._GameWrapper.create(key, container);
      this._wrapper.init();
      this._modal.open();
    } else {
      const container = document.getElementById('games-page-container');
      if (!container) return;
      this._chooser.hidden = true;
      this._gameView.hidden = false;
      this._wrapper = this._GameWrapper.create(key, container);
      this._wrapper.init();
    }
  },

  _returnToChooser() {
    this._destroyWrapper();
    this._gameView.hidden = true;
    this._chooser.hidden = false;
  },

  _destroyWrapper() {
    if (this._wrapper) {
      this._wrapper.destroy();
      this._wrapper = null;
    }
  },

  getTitle() {
    return AppConfig.getPageTitle('Mini Games');
  },

  getMeta() {
    return {
      description: 'A small fun corner — pick a quick mini-game.',
    };
  },
};
