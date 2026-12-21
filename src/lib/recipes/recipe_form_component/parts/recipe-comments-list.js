/**
 * RecipeCommentsList Component
 * ----------------------------
 * Specialized dynamic list component for managing recipe comments.
 * Extends DynamicListComponent to provide single-field comments.
 */

import { DynamicListComponent } from './dynamic-list-component.js';

class RecipeCommentsList extends DynamicListComponent {
  constructor() {
    super();
    this.listTitle = this.getAttribute('title') || 'הערות משפחה:';
    this.containerClass = 'recipe-form__comments-list';
    this.itemClass = 'recipe-form__comment-entry';
    this.addButtonClass = 'recipe-form__button--add-comment';
    this.removeButtonClass = 'recipe-form__button--remove-comment';

    this.itemFields = [
      {
        placeholder: 'טיפ, תחליף, זיכרון...',
        className: 'recipe-form__input--comment',
        name: 'comment',
      },
    ];
  }

  /**
   * Creates a new list item with the specified fields.
   * Overridden to match the button order (minus then plus) of ingredients.
   * @param {boolean} includeRemoveButton - Whether to include remove button
   */
  createListItem(includeRemoveButton = true) {
    const fieldsHTML = this.itemFields
      .map(
        (field) =>
          `<input type="text" class="recipe-form__input ${field.className || ''}" 
              placeholder="${field.placeholder}" name="${field.name || ''}">`,
      )
      .join('');

    const removeButtonHTML = `<button type="button" class="recipe-form__button ${this.removeButtonClass}"${!includeRemoveButton ? ' style="visibility:hidden;pointer-events:none"' : ''}>-</button>`;

    return `
      <div class="${this.itemClass}">
        ${fieldsHTML}
        ${removeButtonHTML}
        <button type="button" class="recipe-form__button ${this.addButtonClass}">+</button>
      </div>
    `;
  }

  createInitialItem() {
    return this.createListItem(false);
  }

  setupAdditionalEventListeners() {
    const container = this.shadowRoot.querySelector('.list-items-container');
    container.addEventListener('input', () => {
      this.updateFirstItemRemoveButton();
    });
  }

  /**
   * Removes a comment row, or clears the sole remaining comment row so the user
   * can remove the last comment while keeping an empty input + add button.
   * @param {Event} event - Click event from remove button
   */
  removeListItem(event) {
    const container = this.shadowRoot.querySelector('.list-items-container');
    const items = container.querySelectorAll(`.${this.itemClass}`);

    if (items.length <= 1) {
      const input = items[0]?.querySelector('input');
      if (input && input.value !== '') {
        input.value = '';
        this.updateFirstItemRemoveButton();
        this.dispatchChangeEvent('item-removed');
      }
      return;
    }

    super.removeListItem(event);
  }

  /**
   * Gets all non-empty comments from the list
   * @returns {string[]} Array of strings
   */
  getData() {
    const container = this.shadowRoot.querySelector('.list-items-container');
    const items = container.querySelectorAll(`.${this.itemClass}`);
    const data = [];

    items.forEach((item) => {
      const input = item.querySelector('input');
      if (input && input.value.trim()) {
        data.push(input.value.trim());
      }
    });

    return data;
  }

  /**
   * Populates the list with comments
   * @param {string[]} comments - Array of comment strings
   */
  populateData(comments) {
    if (!Array.isArray(comments) || comments.length === 0) {
      this.clearList();
      return;
    }

    const container = this.shadowRoot.querySelector('.list-items-container');
    container.innerHTML = '';

    comments.forEach((comment) => {
      const itemHTML = this.createListItem(true);
      const tempDiv = document.createElement('div');
      tempDiv.innerHTML = itemHTML;
      const itemElement = tempDiv.firstElementChild;

      const input = itemElement.querySelector('input');
      if (input) {
        input.value = typeof comment === 'string' ? comment : '';
      }

      container.appendChild(itemElement);
    });

    this.updateFirstItemRemoveButton();
  }

  /**
   * Updates the first item's remove button based on total count and text.
   * Keeps the remove button visible on a single non-empty comment so the user
   * can remove the last comment directly.
   */
  updateFirstItemRemoveButton() {
    const container = this.shadowRoot.querySelector('.list-items-container');
    const items = container.querySelectorAll(`.${this.itemClass}`);
    if (items.length === 0) return;

    const firstItem = items[0];
    const removeButton = firstItem.querySelector(`.${this.removeButtonClass}`);
    if (!removeButton) return;

    const firstHasText = Boolean(firstItem.querySelector('input')?.value?.trim());
    const showRemove = items.length > 1 || firstHasText;

    removeButton.style.visibility = showRemove ? '' : 'hidden';
    removeButton.style.pointerEvents = showRemove ? '' : 'none';
  }

  /**
   * Sets validation state for the comments list
   * @param {Object} errors - Validation errors
   */
  setValidationState(errors) {
    const inputs = this.shadowRoot.querySelectorAll('input');
    inputs.forEach((input) => {
      input.classList.remove('recipe-form__input--invalid');
    });

    if (errors && errors.comments) {
      inputs.forEach((input) => {
        input.classList.add('recipe-form__input--invalid');
      });
    }
  }
}

customElements.define('recipe-comments-list', RecipeCommentsList);

export { RecipeCommentsList };
