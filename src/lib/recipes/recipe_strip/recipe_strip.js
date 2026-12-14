import '../recipe-card/recipe-card.js';

const hasImage = (recipe) => Array.isArray(recipe?.images) && recipe.images.length > 0;

class RecipeStrip extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._pendingRecipes = null;
    this._pendingLoadingCount = 0;
  }

  connectedCallback() {
    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; }
        .grid {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 20px;
        }
        @media (max-width: 768px) {
          .grid {
            grid-template-columns: repeat(2, 1fr);
            gap: 14px;
          }
          /* mobile-single-row: one row of two on a phone */
          :host([mobile-single-row]) .grid > :nth-child(n + 3) {
            display: none;
          }
        }
      </style>
      <div class="grid"></div>
    `;

    if (this._pendingRecipes) {
      this._renderRecipes(this._pendingRecipes);
      this._pendingRecipes = null;
      this._pendingLoadingCount = 0;
    } else if (this._pendingLoadingCount > 0) {
      this._renderSkeletons(this._pendingLoadingCount);
      this._pendingLoadingCount = 0;
    }
  }

  /**
   * Show skeleton <recipe-card> placeholders while the strip's recipes load (#150).
   * @param {number} [count=4]
   */
  showLoading(count = 4) {
    if (!this.shadowRoot.querySelector('.grid')) {
      this._pendingLoadingCount = count;
      return;
    }
    this._renderSkeletons(count);
  }

  _renderSkeletons(count) {
    const grid = this.shadowRoot.querySelector('.grid');
    if (!grid) return;
    grid.innerHTML = '';
    this.toggleAttribute('compact', false);
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < count; i++) {
      const card = document.createElement('recipe-card');
      fragment.appendChild(card);
    }
    grid.appendChild(fragment);
  }

  /**
   * Populate the strip with recipes. A `hide-statuses` attribute on the strip is
   * passed to its cards.
   *
   * With `compact-if-no-images`, when none of the recipes has an image all the
   * cards go compact (no photo placeholder) and the strip gets `compact`.
   * Needs recipe objects (IDs alone don't say whether there's an image).
   *
   * Content the page puts in the strip's
   * `after` slot (e.g. an "add a recipe" tile) follows the cards as the last
   * grid item.
   *
   * @param {Array<string|Object>} items - Recipe IDs (strings) or recipe objects with an `.id` field.
   *   Passing objects skips the per-card Firestore fetch.
   */
  setRecipes(items) {
    this._pendingLoadingCount = 0;
    if (!this.shadowRoot.querySelector('.grid')) {
      this._pendingRecipes = items;
      return;
    }
    this._renderRecipes(items);
  }

  _renderRecipes(items) {
    const grid = this.shadowRoot.querySelector('.grid');
    grid.innerHTML = '';

    const compact = this._allWithoutImages(items || []);
    this.toggleAttribute('compact', compact);

    (items || []).forEach((item) => {
      const card = document.createElement('recipe-card');
      if (compact) card.setAttribute('compact', '');
      // Statuses the strip's context already says (e.g. "to try" in a to-try row)
      if (this.hasAttribute('hide-statuses')) {
        card.setAttribute('hide-statuses', this.getAttribute('hide-statuses'));
      }
      if (typeof item === 'string') {
        card.setAttribute('recipe-id', item);
      } else {
        card.setAttribute('recipe-id', item.id);
        card.recipeData = item;
      }
      grid.appendChild(card);
    });

    const after = document.createElement('slot');
    after.name = 'after';
    grid.appendChild(after);
  }

  /** Opted in, and every item is a recipe object without an image. */
  _allWithoutImages(items) {
    if (!this.hasAttribute('compact-if-no-images') || !items.length) return false;
    return items.every((item) => item && typeof item === 'object' && !hasImage(item));
  }
}

customElements.define('recipe-strip', RecipeStrip);
