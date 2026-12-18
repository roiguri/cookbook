/**
 * AvatarBuilder Component (Curated Soft Minimal Clay Picker + Photo-to-Clay Studio)
 * @class
 * @extends HTMLElement
 *
 * Pure UI picker for Cookbook's 24 curated illustrated clay avatars (shared with Mobile):
 *   - דמויות (12): clean circles, accessible labels only
 *   - אוכל עם אופי (8): playful food mascots with short Hebrew names
 *   - חיות מטבח (4): rhyming kitchen animals with short Hebrew names
 *
 * Plus (when `canGenerateFromPhoto = true`, approved & manager users):
 *   - Collapsible "צור אווטאר אישי מתמונה" studio with chef hat, apron, and held item
 *   - Preview before saving (`hasUnsavedChanges` is true while an unsaved preview is open)
 *   - Pinned "האווטאר האישי שלי" row with 1-tap restore and remove ("הסר") action
 *
 * @fires avatar-builder-save - detail: { avatarId: string | null, avatarUrl: string }
 * @fires avatar-builder-generate - detail: { file: File, options: { chefHat: boolean, apronColor: string, heldItem: string } }
 * @fires avatar-builder-save-generated - detail: { base64: string, mimeType: string }
 * @fires avatar-builder-remove-custom
 */
import {
  AVATAR_COLOR_OPTIONS,
  AVATAR_HEADWEAR_OPTIONS,
  AVATAR_HELD_ITEM_OPTIONS,
  AVATAR_OUTFIT_OPTIONS,
  CURATED_AVATARS,
  getAbsoluteCuratedAvatarUrl,
  getCuratedAvatarIdFromUrl,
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
    this._canGenerate = false;
    this._busy = false;
    this._rendered = false;

    // Photo-to-clay studio state
    this._studioOpen = false;
    this._selectedFile = null;
    this._sourcePreviewUrl = null;
    this._headwear = 'none';
    this._outfit = 'apron';
    this._color = 'sage';
    this._heldItem = 'none';
    this._generating = false;
    this._savingGenerated = false;
    this._generated = null;
    this._genError = null;
  }

  connectedCallback() {
    if (!this._rendered) {
      this._render();
      this._bindEvents();
      this._rendered = true;
    }
    this._syncUI();
  }

  disconnectedCallback() {
    if (this._sourcePreviewUrl) {
      URL.revokeObjectURL(this._sourcePreviewUrl);
      this._sourcePreviewUrl = null;
    }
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

  get canGenerateFromPhoto() {
    return this._canGenerate;
  }

  set canGenerateFromPhoto(allowed) {
    this._canGenerate = Boolean(allowed);
    if (this._rendered) this._syncUI();
  }

  get hasUnsavedChanges() {
    return Boolean(this._generated);
  }

  discardChanges() {
    this._generated = null;
    this._genError = null;
    this._generating = false;
    this._savingGenerated = false;
    if (this._rendered) this._syncUI();
  }

  setBusy(busy) {
    this._busy = Boolean(busy);
    if (this._rendered) this._syncUI();
  }

  setGeneratedPreview(result) {
    this._generating = false;
    this._genError = null;
    this._generated = result || null;
    if (this._rendered) this._syncUI();
  }

  setGenerateError(message) {
    this._generating = false;
    this._savingGenerated = false;
    this._genError = message || 'הפעולה נכשלה. נסו שוב.';
    if (this._rendered) this._syncUI();
  }

  markSaved(avatarUrl, customAvatarUrl) {
    this._busy = false;
    this._savingGenerated = false;
    this._generated = null;
    this._genError = null;
    this._selectedFile = null;
    if (this._sourcePreviewUrl) {
      URL.revokeObjectURL(this._sourcePreviewUrl);
      this._sourcePreviewUrl = null;
    }
    this._studioOpen = false;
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

  _renderChips(group, options) {
    return options
      .map(
        (opt) => `
          <button
            type="button"
            class="chip"
            data-chip-group="${group}"
            data-chip-value="${opt.id}"
          >${opt.label}</button>
        `,
      )
      .join('');
  }

  _render() {
    this.shadowRoot.innerHTML = `
      <style>
        :host {
          display: block;
          direction: rtl;
          font-family: var(--font-ui, inherit);
        }
        [hidden] { display: none !important; }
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
        .hero-circle img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .hero-placeholder { font-size: 26px; color: var(--ink-3); }
        .hero-title { font-size: 15.5px; font-weight: 700; color: var(--ink); }
        .hero-sub { font-size: 12.5px; color: var(--ink-3); margin-top: 2px; }

        /* Photo-to-clay studio card */
        .studio-card {
          border-radius: 18px;
          background: var(--surface-0);
          border: 1px solid var(--primary);
          overflow: hidden;
        }
        .studio-header {
          width: 100%;
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 12px 14px;
          border: none;
          background: var(--primary-soft, var(--surface-2));
          cursor: pointer;
          font-family: inherit;
          text-align: start;
        }
        .studio-icon {
          width: 34px;
          height: 34px;
          border-radius: 50%;
          background: var(--surface-0);
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 16px;
          flex-shrink: 0;
        }
        .studio-hmeta { flex: 1; }
        .studio-htitle { font-size: 14px; font-weight: 700; color: var(--primary); }
        .studio-hsub { font-size: 12px; color: var(--ink-2); margin-top: 2px; }
        .studio-chevron { font-size: 12px; color: var(--ink-3); }
        .studio-body {
          padding: 14px;
          display: flex;
          flex-direction: column;
          gap: 14px;
        }
        .photo-row {
          display: flex;
          align-items: center;
          gap: 12px;
        }
        .source-thumb {
          width: 60px;
          height: 60px;
          border-radius: 12px;
          overflow: hidden;
          border: 1px solid var(--hairline);
          background: var(--surface-2);
          flex-shrink: 0;
        }
        .source-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .pick-btn {
          flex: 1;
          padding: 10px 14px;
          border-radius: 12px;
          border: 1px solid var(--hairline);
          background: var(--surface-1, var(--surface-2));
          color: var(--primary);
          font-family: inherit;
          font-size: 13px;
          font-weight: 700;
          cursor: pointer;
        }
        .opt-group { display: flex; flex-direction: column; gap: 6px; }
        .opt-label { font-size: 12.5px; font-weight: 700; color: var(--ink-2); }
        .chip-row { display: flex; flex-wrap: wrap; gap: 6px; }
        .chip {
          padding: 6px 11px;
          border-radius: 999px;
          border: 1px solid var(--hairline);
          background: var(--surface-1, var(--surface-2));
          color: var(--ink-2);
          font-family: inherit;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
        }
        .chip.active {
          background: var(--primary-soft, var(--surface-2));
          border-color: var(--primary);
          color: var(--primary);
          font-weight: 700;
        }
        .btn-primary {
          width: 100%;
          padding: 11px 16px;
          border-radius: 12px;
          border: none;
          background: var(--primary);
          color: var(--surface-0);
          font-family: inherit;
          font-size: 14px;
          font-weight: 700;
          cursor: pointer;
        }
        .btn-primary:disabled { opacity: 0.55; cursor: default; }
        .btn-secondary {
          width: 100%;
          padding: 9px 14px;
          border-radius: 12px;
          border: 1px solid var(--hairline);
          background: var(--surface-1, var(--surface-2));
          color: var(--primary);
          font-family: inherit;
          font-size: 13px;
          font-weight: 700;
          cursor: pointer;
        }
        .preview-box {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 10px;
          text-align: center;
        }
        .gen-circle {
          width: 128px;
          height: 128px;
          border-radius: 50%;
          overflow: hidden;
          border: 3px solid var(--primary);
          background: var(--surface-2);
        }
        .gen-circle img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .replace-hint { font-size: 12px; color: var(--ink-2); }
        .quota-text { font-size: 12px; color: var(--ink-3); }
        .gen-error { font-size: 12.5px; color: var(--danger, var(--ink)); text-align: center; }

        /* Pinned custom avatar + curated grid */
        .section { display: flex; flex-direction: column; gap: 10px; }
        .section-title { font-size: 13.5px; font-weight: 700; color: var(--ink-2); }
        .custom-wrap {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 8px 10px;
          border-radius: 14px;
          background: var(--surface-0);
          border: 1px solid var(--hairline);
        }
        .custom-wrap.selected {
          border-color: var(--primary);
          background: var(--primary-soft, var(--surface-2));
        }
        .custom-select {
          flex: 1;
          display: flex;
          align-items: center;
          gap: 12px;
          border: none;
          background: transparent;
          padding: 0;
          cursor: pointer;
          font-family: inherit;
          text-align: start;
        }
        .custom-thumb {
          width: 48px;
          height: 48px;
          border-radius: 50%;
          overflow: hidden;
          border: 2px solid var(--hairline);
          flex-shrink: 0;
        }
        .custom-wrap.selected .custom-thumb { border-color: var(--primary); }
        .custom-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .custom-meta { flex: 1; }
        .custom-title { font-size: 13.5px; font-weight: 700; color: var(--ink); }
        .custom-sub { font-size: 12px; color: var(--ink-3); margin-top: 2px; }
        .custom-check { font-size: 16px; font-weight: 700; color: var(--primary); display: none; }
        .custom-wrap.selected .custom-check { display: block; }
        .remove-custom-btn {
          border: none;
          background: transparent;
          color: var(--ink-3);
          font-family: inherit;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          padding: 6px 8px;
          border-radius: 8px;
        }
        .remove-custom-btn:hover { background: var(--surface-2); color: var(--ink); }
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
        .tile:hover:not(:disabled) { transform: scale(1.04); }
        .tile:disabled { opacity: 0.7; cursor: default; }
        .tile:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; border-radius: 12px; }
        .circle-frame { position: relative; width: 100%; aspect-ratio: 1; display: block; }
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
        .tile.selected .tile-circle { border: 3px solid var(--primary); }
        .tile-circle img { width: 100%; height: 100%; object-fit: cover; display: block; }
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
        .tile.selected .check-badge { display: flex; }
        .tile-label {
          font-size: 11.5px;
          font-weight: 600;
          color: var(--ink-2);
          text-align: center;
          line-height: 1.25;
        }
        .tile.selected .tile-label { color: var(--primary); font-weight: 700; }
      </style>
      <div class="root">
        <div class="hero-card">
          <div class="hero-circle" id="preview-circle"></div>
          <div>
            <div class="hero-title" id="preview-title"></div>
            <div class="hero-sub">לחיצה על כל דמות מעדכנת את האווטאר מיד</div>
          </div>
        </div>

        <div class="studio-card" id="studio-card" hidden>
          <button type="button" class="studio-header" id="studio-toggle" aria-expanded="false">
            <span class="studio-icon" aria-hidden="true">✨</span>
            <span class="studio-hmeta">
              <div class="studio-htitle">צור אווטאר אישי מתמונה</div>
              <div class="studio-hsub">מעלים תמונה ומעצבים אווטאר אישי בסגנון האפליקציה</div>
            </span>
            <span class="studio-chevron" id="studio-chevron">▼</span>
          </button>
          <div class="studio-body" id="studio-body" hidden>
            <input type="file" id="photo-file-input" accept="image/*" hidden />

            <div id="studio-form">
              <div class="photo-row">
                <div class="source-thumb" id="source-thumb" hidden></div>
                <button type="button" class="pick-btn" id="pick-photo-btn">בחירת תמונה מהמכשיר</button>
              </div>

              <div class="opt-group" style="margin-top: 12px;">
                <div class="opt-label">כיסוי ראש</div>
                <div class="chip-row">${this._renderChips('headwear', AVATAR_HEADWEAR_OPTIONS)}</div>
              </div>

              <div class="opt-group" style="margin-top: 12px;">
                <div class="opt-label">לבוש</div>
                <div class="chip-row">${this._renderChips('outfit', AVATAR_OUTFIT_OPTIONS)}</div>
              </div>

              <div class="opt-group" style="margin-top: 12px;">
                <div class="opt-label">צבע</div>
                <div class="chip-row">${this._renderChips('color', AVATAR_COLOR_OPTIONS)}</div>
              </div>

              <div class="opt-group" style="margin-top: 12px;">
                <div class="opt-label">אביזר ביד</div>
                <div class="chip-row">${this._renderChips('heldItem', AVATAR_HELD_ITEM_OPTIONS)}</div>
              </div>

              <button type="button" class="btn-primary" id="generate-btn" style="margin-top: 14px;" disabled>צור אווטאר</button>
            </div>

            <div class="preview-box" id="studio-preview" hidden>
              <div class="gen-circle" id="gen-circle"></div>
              <div class="replace-hint" id="replace-hint" hidden>שמירה תחליף את האווטאר האישי הקיים שלך</div>
              <div class="quota-text" id="quota-text"></div>
              <button type="button" class="btn-primary" id="save-generated-btn">שמור כאווטאר שלי</button>
              <button type="button" class="btn-secondary" id="retry-generated-btn">שנה אפשרויות ונסה שוב</button>
            </div>

            <div class="gen-error" id="gen-error" hidden></div>
          </div>
        </div>

        <div class="section" id="custom-section" hidden>
          <div class="section-title">האווטאר האישי שלי</div>
          <div class="custom-wrap" id="custom-wrap">
            <button type="button" class="custom-select" id="custom-avatar-btn" aria-pressed="false">
              <span class="custom-thumb" id="custom-thumb"></span>
              <span class="custom-meta">
                <div class="custom-title">האווטאר השמור שלך</div>
                <div class="custom-sub" id="custom-sub"></div>
              </span>
              <span class="custom-check" aria-hidden="true">✓</span>
            </button>
            <button type="button" class="remove-custom-btn" id="remove-custom-btn" aria-label="הסר אווטאר אישי">הסר</button>
          </div>
        </div>

        ${this._renderSection('דמויות', PEOPLE_AVATARS)}
        ${this._renderSection('אוכל עם אופי', FOOD_AVATARS)}
        ${this._renderSection('חיות מטבח', ANIMAL_AVATARS)}
      </div>
    `;
  }

  _bindEvents() {
    const fileInput = this.shadowRoot.getElementById('photo-file-input');
    fileInput?.addEventListener('change', () => {
      const file = fileInput.files?.[0] || null;
      if (!file) return;
      if (this._sourcePreviewUrl) URL.revokeObjectURL(this._sourcePreviewUrl);
      this._selectedFile = file;
      this._sourcePreviewUrl = URL.createObjectURL(file);
      this._generated = null;
      this._genError = null;
      this._syncUI();
    });

    this.shadowRoot.addEventListener('click', (e) => {
      if (e.target.closest?.('#studio-toggle')) {
        this._studioOpen = !this._studioOpen;
        this._syncUI();
        return;
      }

      if (e.target.closest?.('#pick-photo-btn') && !this._generating) {
        fileInput?.click();
        return;
      }

      const chip = e.target.closest?.('.chip[data-chip-group]');
      if (chip && !this._generating) {
        const group = chip.dataset.chipGroup;
        const val = chip.dataset.chipValue;
        if (group === 'headwear') this._headwear = val;
        if (group === 'outfit') this._outfit = val;
        if (group === 'color') this._color = val;
        if (group === 'heldItem') this._heldItem = val;
        this._syncUI();
        return;
      }

      if (e.target.closest?.('#retry-generated-btn')) {
        if (this._savingGenerated || this._generating) return;
        this._generated = null;
        this._genError = null;
        this._syncUI();
        return;
      }

      if (e.target.closest?.('#generate-btn')) {
        if (!this._selectedFile || this._generating || this._savingGenerated) return;
        this._generating = true;
        this._genError = null;
        this._syncUI();
        this.dispatchEvent(
          new CustomEvent('avatar-builder-generate', {
            detail: {
              file: this._selectedFile,
              options: {
                headwear: this._headwear,
                outfit: this._outfit,
                color: this._color,
                heldItem: this._heldItem,
              },
            },
            bubbles: true,
            composed: true,
          }),
        );
        return;
      }

      if (e.target.closest?.('#save-generated-btn')) {
        if (!this._generated || this._savingGenerated || this._generating) return;
        this._savingGenerated = true;
        this._genError = null;
        this._syncUI();
        this.dispatchEvent(
          new CustomEvent('avatar-builder-save-generated', {
            detail: {
              base64: this._generated.base64,
              mimeType: this._generated.mimeType,
            },
            bubbles: true,
            composed: true,
          }),
        );
        return;
      }

      if (this._busy) return;

      if (e.target.closest?.('#remove-custom-btn') && this._customUrl) {
        this.setBusy(true);
        this.dispatchEvent(
          new CustomEvent('avatar-builder-remove-custom', {
            bubbles: true,
            composed: true,
          }),
        );
        return;
      }

      const customBtn = e.target.closest?.('#custom-avatar-btn');
      if (customBtn && this._customUrl && this._customUrl !== this._activeUrl) {
        this._triggerSelect(null, this._customUrl);
        return;
      }

      const tile = e.target.closest?.('.tile[data-avatar-id]');
      if (tile) {
        const id = tile.dataset.avatarId || null;
        const activeId = getCuratedAvatarIdFromUrl(this._activeUrl);
        if (!id || id === activeId) return;
        const origin =
          typeof window !== 'undefined' && window.location?.protocol === 'https:'
            ? window.location.origin
            : undefined;
        const nextUrl = getAbsoluteCuratedAvatarUrl(id, origin);
        if (!nextUrl) return;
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
    const previewImgSrc = activeItem?.url || this._activeUrl;
    if (previewCircle) {
      previewCircle.innerHTML = previewImgSrc
        ? `<img src="${previewImgSrc}" alt="${activeItem?.label || 'אווטאר'}" />`
        : `<span class="hero-placeholder" aria-hidden="true">👤</span>`;
    }
    if (previewTitle) {
      previewTitle.textContent = isCustomActive
        ? 'האווטאר האישי שלי'
        : activeItem?.showLabel
          ? activeItem.label
          : 'האווטאר שלי';
    }

    // Photo-to-clay studio sync
    const studioCard = this.shadowRoot.getElementById('studio-card');
    const studioToggle = this.shadowRoot.getElementById('studio-toggle');
    const studioChevron = this.shadowRoot.getElementById('studio-chevron');
    const studioBody = this.shadowRoot.getElementById('studio-body');
    if (studioCard && studioToggle && studioBody) {
      studioCard.hidden = !this._canGenerate;
      studioBody.hidden = !this._studioOpen;
      studioToggle.setAttribute('aria-expanded', this._studioOpen ? 'true' : 'false');
      if (studioChevron) studioChevron.textContent = this._studioOpen ? '▲' : '▼';

      const formEl = this.shadowRoot.getElementById('studio-form');
      const prevEl = this.shadowRoot.getElementById('studio-preview');
      const sourceThumb = this.shadowRoot.getElementById('source-thumb');
      const pickBtn = this.shadowRoot.getElementById('pick-photo-btn');
      const genBtn = this.shadowRoot.getElementById('generate-btn');
      const genCircle = this.shadowRoot.getElementById('gen-circle');
      const replaceHint = this.shadowRoot.getElementById('replace-hint');
      const quotaText = this.shadowRoot.getElementById('quota-text');
      const saveGenBtn = this.shadowRoot.getElementById('save-generated-btn');
      const retryGenBtn = this.shadowRoot.getElementById('retry-generated-btn');
      const errEl = this.shadowRoot.getElementById('gen-error');

      const hasGenerated = Boolean(this._generated);
      if (formEl) formEl.hidden = hasGenerated;
      if (prevEl) prevEl.hidden = !hasGenerated;

      if (sourceThumb) {
        sourceThumb.hidden = !this._sourcePreviewUrl;
        if (this._sourcePreviewUrl) {
          sourceThumb.innerHTML = `<img src="${this._sourcePreviewUrl}" alt="תמונה נבחרת" />`;
        }
      }
      if (pickBtn) {
        pickBtn.textContent = this._selectedFile ? 'החלפת תמונה' : 'בחירת תמונה מהמכשיר';
        pickBtn.disabled = this._generating;
      }
      if (genBtn) {
        genBtn.disabled = !this._selectedFile || this._generating;
        genBtn.textContent = this._generating ? 'יוצר את האווטאר שלך...' : 'צור אווטאר';
      }

      this.shadowRoot.querySelectorAll('.chip[data-chip-group]').forEach((chip) => {
        const g = chip.dataset.chipGroup;
        const v = chip.dataset.chipValue;
        const isActive =
          (g === 'headwear' && this._headwear === v) ||
          (g === 'outfit' && this._outfit === v) ||
          (g === 'color' && this._color === v) ||
          (g === 'heldItem' && this._heldItem === v);
        chip.classList.toggle('active', isActive);
        chip.disabled = this._generating;
      });

      if (hasGenerated && genCircle) {
        const uri = `data:${this._generated.mimeType || 'image/png'};base64,${this._generated.base64}`;
        genCircle.innerHTML = `<img src="${uri}" alt="תצוגה מקדימה" />`;
        if (replaceHint) replaceHint.hidden = !this._customUrl;
        if (quotaText) {
          quotaText.textContent = `נותרו ${this._generated.remainingToday} מתוך ${this._generated.dailyLimit} יצירות להיום`;
        }
        if (saveGenBtn) {
          saveGenBtn.disabled = this._savingGenerated || this._generating;
          saveGenBtn.textContent = this._savingGenerated ? 'שומר...' : 'שמור כאווטאר שלי';
        }
        if (retryGenBtn) {
          retryGenBtn.disabled = this._savingGenerated || this._generating;
          retryGenBtn.textContent = 'שנה אפשרויות ונסה שוב';
        }
      }

      if (errEl) {
        errEl.hidden = !this._genError;
        errEl.textContent = this._genError || '';
      }
    }

    const customSection = this.shadowRoot.getElementById('custom-section');
    const customWrap = this.shadowRoot.getElementById('custom-wrap');
    const customBtn = this.shadowRoot.getElementById('custom-avatar-btn');
    const removeBtn = this.shadowRoot.getElementById('remove-custom-btn');
    const customThumb = this.shadowRoot.getElementById('custom-thumb');
    const customSub = this.shadowRoot.getElementById('custom-sub');
    if (customSection && customWrap && customBtn && customThumb && customSub) {
      customSection.hidden = !this._customUrl;
      if (this._customUrl) {
        customThumb.innerHTML = `<img src="${this._customUrl}" alt="האווטאר האישי שלי" />`;
        customWrap.classList.toggle('selected', isCustomActive);
        customBtn.setAttribute('aria-pressed', isCustomActive ? 'true' : 'false');
        customBtn.disabled = this._busy;
        if (removeBtn) removeBtn.disabled = this._busy;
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
