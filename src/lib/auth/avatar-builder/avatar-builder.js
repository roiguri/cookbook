/**
 * AvatarBuilder Component (Curated Soft Minimal Clay Avatar Picker — Instant Save)
 * @class
 * @extends HTMLElement
 *
 * Pure UI picker for Cookbook's 24 curated illustrated clay avatars (shared with Mobile):
 *   - דמויות (12): clean circles, accessible labels only
 *   - אוכל עם אופי (8): playful food mascots with short Hebrew names
 *   - חיות מטבח (4): rhyming kitchen animals with short Hebrew names
 *
 * Tapping any avatar immediately fires `avatar-builder-save` with `{ avatarId, avatarUrl }`
 * (Option B: instant save, no Save button or unsaved-changes dialog). If the user has a
 * personal uploaded/generated `customAvatarUrl`, it stays pinned at the top so switching
 * to a curated preset never causes it to disappear.
 *
 * @fires avatar-builder-save - detail: { avatarId: string | null, avatarUrl: string }
 */
import {
  CURATED_AVATARS,
  getCuratedAvatarIdFromUrl,
  getCuratedAvatarUrl,
} from '../../../js/utils/avatar/avatar-catalog.js';

const PEOPLE_AVATARS = CURATED_AVATARS.filter((item) => item.category === 'people');
const FOOD_AVATARS = CURATED_AVATARS.filter((item) => item.category === 'food');
const ANIMAL_AVATARS = CURATED_AVATARS.filter((item) => item.category === 'animals');

class AvatarBuilder extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._activeUrl = null;
    this._customUrl = null;
    this._busy = false;
    this._rendered = false;
  }

  connectedCallback() {
    if (!this._rendered) {
      this._render();
      this._bindEvents();
      this._rendered = true;
    }
    this._syncUI();
  }

  get avatarUrl() {
    return this._activeUrl;
  }

  set avatarUrl(url) {
    this._activeUrl = typeof url === 'string' && url ? url : null;
    if (this._rendered) this._syncUI();
  }

  get customAvatarUrl() {
    return this._customUrl;
  }

  set customAvatarUrl(url) {
    this._customUrl = typeof url === 'string' && url ? url : null;
    if (this._rendered) this._syncUI();
  }

  // Instant-save presets never leave unsaved dirty state
  get hasUnsavedChanges() {
    return false;
  }

  discardChanges() {
    // No-op for instant-save presets
  }

  setBusy(busy) {
    this._busy = Boolean(busy);
    if (this._rendered) this._syncUI();
  }

  markSaved(avatarUrl, customAvatarUrl) {
    this._busy = false;
    this._activeUrl = typeof avatarUrl === 'string' && avatarUrl ? avatarUrl : null;
    if (customAvatarUrl !== undefined) {
      this._customUrl =
        typeof customAvatarUrl === 'string' && customAvatarUrl ? customAvatarUrl : null;
    }
    if (this._rendered) this._syncUI();
  }

  _renderSection(title, items) {
    const tiles = items
      .map(
        (item) => `
          <button
            type="button"
            class="tile"
            data-avatar-id="${item.id}"
            aria-label="${item.label}"
            aria-pressed="false"
            title="${item.label}"
          >
            <span class="circle-frame">
              <span class="tile-circle">
                <img src="${item.url}" alt="${item.label}" loading="lazy" />
              </span>
              <span class="check-badge" aria-hidden="true">✓</span>
            </span>
            ${item.showLabel ? `<span class="tile-label">${item.label}</span>` : ''}
          </button>
        `,
      )
      .join('');

    return `
      <div class="section">
        <div class="section-title">${title}</div>
        <div class="grid">${tiles}</div>
      </div>
    `;
  }

  _render() {
    this.shadowRoot.innerHTML = `
      <style>
        :host {
          display: block;
          direction: rtl;
          font-family: var(--font-ui, inherit);
        }
        .root {
          display: flex;
          flex-direction: column;
          gap: 18px;
        }
        .hero-card {
          display: flex;
          align-items: center;
          gap: 14px;
          padding: 14px 16px;
          border-radius: 18px;
          background: var(--surface-0);
          border: 1px solid var(--hairline);
        }
        .hero-circle {
          width: 68px;
          height: 68px;
          border-radius: 50%;
          overflow: hidden;
          background: var(--surface-2);
          border: 3px solid var(--primary-soft, var(--surface-2));
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }
        .hero-circle img {
          width: 100%;
          height: 100%;
          object-fit: cover;
          display: block;
        }
        .hero-placeholder {
          font-size: 26px;
          color: var(--ink-3);
        }
        .hero-title {
          font-size: 15.5px;
          font-weight: 700;
          color: var(--ink);
        }
        .hero-sub {
          font-size: 12.5px;
          color: var(--ink-3);
          margin-top: 2px;
        }
        .section {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .section-title {
          font-size: 13.5px;
          font-weight: 700;
          color: var(--ink-2);
        }
        .custom-section[hidden] {
          display: none;
        }
        .custom-row {
          width: 100%;
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 10px 12px;
          border-radius: 14px;
          background: var(--surface-0);
          border: 1px solid var(--hairline);
          cursor: pointer;
          font-family: inherit;
          text-align: start;
        }
        .custom-row.selected {
          border-color: var(--primary);
          background: var(--primary-soft, var(--surface-2));
        }
        .custom-thumb {
          width: 48px;
          height: 48px;
          border-radius: 50%;
          overflow: hidden;
          border: 2px solid var(--hairline);
          flex-shrink: 0;
        }
        .custom-row.selected .custom-thumb {
          border-color: var(--primary);
        }
        .custom-thumb img {
          width: 100%;
          height: 100%;
          object-fit: cover;
          display: block;
        }
        .custom-meta {
          flex: 1;
        }
        .custom-title {
          font-size: 13.5px;
          font-weight: 700;
          color: var(--ink);
        }
        .custom-sub {
          font-size: 12px;
          color: var(--ink-3);
          margin-top: 2px;
        }
        .custom-check {
          font-size: 16px;
          font-weight: 700;
          color: var(--primary);
          display: none;
        }
        .custom-row.selected .custom-check {
          display: block;
        }
        .grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 12px 10px;
        }
        .tile {
          background: transparent;
          border: none;
          padding: 0;
          cursor: pointer;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 6px;
          font-family: inherit;
          transition: transform 140ms ease;
        }
        .tile:hover:not(:disabled) {
          transform: scale(1.04);
        }
        .tile:disabled {
          opacity: 0.7;
          cursor: default;
        }
        .tile:focus-visible {
          outline: 2px solid var(--primary);
          outline-offset: 2px;
          border-radius: 12px;
        }
        .circle-frame {
          position: relative;
          width: 100%;
          aspect-ratio: 1;
          display: block;
        }
        .tile-circle {
          display: block;
          width: 100%;
          height: 100%;
          border-radius: 50%;
          overflow: hidden;
          background: var(--surface-2);
          border: 2px solid var(--hairline);
          box-sizing: border-box;
        }
        .tile.selected .tile-circle {
          border: 3px solid var(--primary);
        }
        .tile-circle img {
          width: 100%;
          height: 100%;
          object-fit: cover;
          display: block;
        }
        .check-badge {
          position: absolute;
          bottom: 0;
          inset-inline-end: 0;
          width: 22px;
          height: 22px;
          border-radius: 50%;
          background: var(--primary);
          color: var(--surface-0);
          border: 2px solid var(--surface-0);
          font-size: 12px;
          font-weight: 700;
          display: none;
          align-items: center;
          justify-content: center;
        }
        .tile.selected .check-badge {
          display: flex;
        }
        .tile-label {
          font-size: 11.5px;
          font-weight: 600;
          color: var(--ink-2);
          text-align: center;
          line-height: 1.25;
        }
        .tile.selected .tile-label {
          color: var(--primary);
          font-weight: 700;
        }
      </style>
      <div class="root">
        <div class="hero-card">
          <div class="hero-circle" id="preview-circle"></div>
          <div>
            <div class="hero-title" id="preview-title"></div>
            <div class="hero-sub">לחיצה על כל דמות מעדכנת את האווטאר מיד</div>
          </div>
        </div>

        <div class="section custom-section" id="custom-section" hidden>
          <div class="section-title">האווטאר האישי שלי</div>
          <button type="button" class="custom-row" id="custom-avatar-btn" aria-pressed="false">
            <span class="custom-thumb" id="custom-thumb"></span>
            <span class="custom-meta">
              <div class="custom-title">האווטאר השמור שלך</div>
              <div class="custom-sub" id="custom-sub"></div>
            </span>
            <span class="custom-check" aria-hidden="true">✓</span>
          </button>
        </div>

        ${this._renderSection('דמויות', PEOPLE_AVATARS)}
        ${this._renderSection('אוכל עם אופי', FOOD_AVATARS)}
        ${this._renderSection('חיות מטבח', ANIMAL_AVATARS)}
      </div>
    `;
  }

  _bindEvents() {
    this.shadowRoot.addEventListener('click', (e) => {
      if (this._busy) return;

      const customBtn = e.target.closest?.('#custom-avatar-btn');
      if (customBtn && this._customUrl && this._customUrl !== this._activeUrl) {
        this._triggerSelect(null, this._customUrl);
        return;
      }

      const tile = e.target.closest?.('.tile[data-avatar-id]');
      if (tile) {
        const id = tile.dataset.avatarId || null;
        const nextUrl = getCuratedAvatarUrl(id);
        if (!nextUrl || nextUrl === this._activeUrl) return;
        this._triggerSelect(id, nextUrl);
      }
    });
  }

  _triggerSelect(avatarId, avatarUrl) {
    this._activeUrl = avatarUrl;
    this.setBusy(true);
    this.dispatchEvent(
      new CustomEvent('avatar-builder-save', {
        detail: { avatarId, avatarUrl },
        bubbles: true,
        composed: true,
      }),
    );
  }

  _syncUI() {
    const activeId = getCuratedAvatarIdFromUrl(this._activeUrl);
    const activeItem = activeId ? CURATED_AVATARS.find((item) => item.id === activeId) : null;
    const isCustomActive = Boolean(this._customUrl && this._activeUrl === this._customUrl);

    const previewCircle = this.shadowRoot.getElementById('preview-circle');
    const previewTitle = this.shadowRoot.getElementById('preview-title');
    if (previewCircle) {
      previewCircle.innerHTML = this._activeUrl
        ? `<img src="${this._activeUrl}" alt="${activeItem?.label || 'אווטאר'}" />`
        : `<span class="hero-placeholder" aria-hidden="true">👤</span>`;
    }
    if (previewTitle) {
      previewTitle.textContent = isCustomActive
        ? 'האווטאר האישי שלי'
        : activeItem?.showLabel
          ? activeItem.label
          : 'האווטאר שלי';
    }

    const customSection = this.shadowRoot.getElementById('custom-section');
    const customBtn = this.shadowRoot.getElementById('custom-avatar-btn');
    const customThumb = this.shadowRoot.getElementById('custom-thumb');
    const customSub = this.shadowRoot.getElementById('custom-sub');
    if (customSection && customBtn && customThumb && customSub) {
      customSection.hidden = !this._customUrl;
      if (this._customUrl) {
        customThumb.innerHTML = `<img src="${this._customUrl}" alt="האווטאר האישי שלי" />`;
        customBtn.classList.toggle('selected', isCustomActive);
        customBtn.setAttribute('aria-pressed', isCustomActive ? 'true' : 'false');
        customBtn.disabled = this._busy;
        customSub.textContent = isCustomActive ? 'פעיל כרגע' : 'לחצו כדי לחזור אליו בכל רגע';
      }
    }

    this.shadowRoot.querySelectorAll('.tile[data-avatar-id]').forEach((tile) => {
      const selected = tile.dataset.avatarId === activeId;
      tile.classList.toggle('selected', selected);
      tile.setAttribute('aria-pressed', selected ? 'true' : 'false');
      tile.disabled = this._busy;
    });
  }
}

if (!customElements.get('avatar-builder')) {
  customElements.define('avatar-builder', AvatarBuilder);
}

export default AvatarBuilder;
