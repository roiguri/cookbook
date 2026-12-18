import './auth-content.js';
import '../../modals/confirmation_modal/confirmation_modal.js';
import authService from '../../../js/services/auth/auth-service.js';
import notificationService from '../../../js/services/users/notification-service.js';
import { UserService } from '../../../js/services/users/user-service.js';
import { isBuiltAvatarUrl } from '../../../js/utils/avatar/avatar-url.js';
import {
  getVisibleNotificationCategories,
  normalizeNotificationPrefs,
} from '@cookbook/core/notification-prefs';

// Firebase auth codes the profile's password / Google-link actions can raise.
// Newer projects report a wrong current password as invalid-credential.
const AUTH_ERRORS = {
  'auth/wrong-password': 'הסיסמה הנוכחית שגויה.',
  'auth/invalid-credential': 'הסיסמה הנוכחית שגויה.',
  'auth/weak-password': 'הסיסמה החדשה חלשה מדי. יש להשתמש בלפחות 6 תווים.',
  'auth/too-many-requests': 'יותר מדי ניסיונות. נסה שנית מאוחר יותר.',
  'auth/network-request-failed': 'שגיאת רשת. בדוק את החיבור שלך.',
  'auth/requires-recent-login': 'יש להתנתק ולהתחבר מחדש לפני פעולה זו.',
  'auth/popup-closed-by-user': 'חלון ההתחברות נסגר לפני סיום.',
  'auth/popup-blocked': 'חלון קופץ נחסם. אנא אפשר חלונות קופצים ונסה שנית.',
  'auth/credential-already-in-use': 'חשבון Google זה כבר מחובר למשתמש אחר.',
  'auth/provider-already-linked': 'חשבון Google כבר מחובר.',
  'auth/no-such-provider': 'חשבון Google אינו מחובר.',
};

const authErrorMessage = (error, fallback) => AUTH_ERRORS[error?.code] || fallback;

class UserProfile extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.selectedAvatarUrl = null;
    this._activePanel = 'details';
  }

  connectedCallback() {
    this.render();
    this.setupEventListeners();
    this.showPanel('details');

    const avatarUrl = authService.getCurrentAvatarUrl();
    if (avatarUrl) this.selectedAvatarUrl = avatarUrl;

    authService.addAuthObserver((state) => {
      if (state.user) this._populateDetails();
    });
  }

  render() {
    this.shadowRoot.innerHTML = `
      <style>
        /* The footer stays at the bottom: of the screen when the tab is shorter, of the
           content when it's taller (the whole modal scrolls then). */
        :host { display: flex; flex-direction: column; }

        /* ---- Panels ---- */
        .profile-body[data-panel="avatar"] { padding-top: 18px; padding-bottom: 14px; }
        @media (max-height: 720px) {
          .profile-body[data-panel="avatar"] { padding-top: 10px; padding-bottom: 8px; }
        }
        .profile-body {
          padding: 28px 40px 32px;
        }

        .section-title {
          font-family: var(--font-mono, monospace);
          font-size: 10.5px; letter-spacing: 0.14em; text-transform: uppercase;
          color: var(--ink-3, #7c7562);
          margin: 0 0 14px;
          display: flex; align-items: center; gap: 10px;
        }
        .section-title::before {
          content: ""; width: 14px; height: 1px;
          background: var(--primary-dark, #386641);
        }
        .section + .section {
          margin-top: 28px; padding-top: 28px;
          border-top: 1px solid var(--hairline, rgba(31,29,24,0.08));
        }
        .section-title.danger { color: var(--secondary-dark, #9a3a3c); }
        .section-title.danger::before { background: var(--secondary-dark, #9a3a3c); }

        /* ---- Field styles ---- */
        .stack { display: flex; flex-direction: column; gap: 16px; }
        .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
        .field { display: flex; flex-direction: column; gap: 6px; }
        .field label {
          font-family: var(--font-ui-he, system-ui, sans-serif);
          font-size: 12px; font-weight: 600;
          color: var(--ink-3, #7c7562);
          display: flex; justify-content: space-between; align-items: baseline;
        }
        .field input, .field textarea {
          font-family: var(--font-ui, system-ui, sans-serif);
          font-size: 14.5px; color: var(--ink, #1f1d18);
          background: var(--surface-0, #faf7f2);
          border: 1px solid var(--hairline-strong, rgba(31,29,24,0.2));
          border-radius: var(--r-sm, 8px);
          padding: 12px 14px; outline: none; width: 100%; box-sizing: border-box;
          transition: border-color var(--dur-1, 160ms), box-shadow var(--dur-1, 160ms);
        }
        .field input:focus, .field textarea:focus {
          border-color: var(--primary, #6a994e);
          box-shadow: 0 0 0 3px rgba(106,153,78,0.12);
        }
        .field input:read-only {
          opacity: 0.6; cursor: default;
        }
        .field input:read-only:focus { box-shadow: none; border-color: var(--hairline-strong, rgba(31,29,24,0.2)); }
        .field textarea { min-height: 80px; resize: vertical; line-height: 1.55; }
        .field .hint {
          font-family: var(--font-mono, monospace);
          font-size: 10.5px; color: var(--ink-3, #7c7562);
        }

        /* Builder skeleton (the app's grey shimmer) */
        .builder-skeleton[hidden] { display: none; }
        .sk {
          display: block;
          background: linear-gradient(90deg, #e0e0e0 25%, #f5f5f5 50%, #e0e0e0 75%);
          background-size: 200% 100%;
          animation: shimmer 1.5s infinite;
        }
        .sk-top { display: flex; align-items: center; gap: 18px; }
        .sk-preview { width: 112px; height: 112px; border-radius: 50%; flex-shrink: 0; }
        .sk-actions { display: flex; flex-direction: column; gap: 8px; }
        .sk-btn { width: 132px; height: 38px; border-radius: var(--r-sm, 8px); }
        .sk-chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 20px 0 14px; }
        .sk-chip { width: 64px; height: 30px; border-radius: var(--r-pill, 999px); }
        .sk-tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(64px, 1fr)); gap: 8px; }
        .sk-tile { aspect-ratio: 1 / 1; border-radius: var(--r-md, 12px); }
        @media (prefers-reduced-motion: reduce) { .sk { animation: none; } }

        @keyframes shimmer {
          0% { background-position: -200% 0; }
          100% { background-position: 200% 0; }
        }

        /* ---- Pref rows ---- */
        .pref {
          display: grid; grid-template-columns: 1fr auto;
          gap: 14px; align-items: center;
          padding: 14px 0;
        }
        .pref + .pref { border-top: 1px solid var(--hairline, rgba(31,29,24,0.08)); }
        .pref .t {
          font-family: var(--font-ui, system-ui, sans-serif);
          font-size: 14px; color: var(--ink, #1f1d18); margin: 0 0 2px;
        }
        .pref .d {
          font-family: var(--font-ui, system-ui, sans-serif);
          font-size: 12.5px; color: var(--ink-3, #7c7562); margin: 0;
        }

        /* ---- Accessible CSS Toggle Switch ---- */
        .switch {
          position: relative; display: inline-flex; align-items: center;
          width: 44px; height: 24px; flex-shrink: 0; cursor: pointer;
        }
        .switch input {
          opacity: 0; width: 0; height: 0; position: absolute;
        }
        .switch-track {
          position: absolute; inset: 0;
          background: var(--hairline-strong, rgba(31,29,24,0.22));
          border-radius: 999px;
          transition: background var(--dur-1, 160ms);
        }
        .switch-track::after {
          content: ""; position: absolute; top: 3px; right: 3px;
          width: 18px; height: 18px; border-radius: 50%;
          background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,0.2);
          transition: transform var(--dur-1, 160ms);
        }
        .switch input:checked + .switch-track {
          background: var(--primary, #6a994e);
        }
        .switch input:checked + .switch-track::after {
          transform: translateX(-20px);
        }
        .switch input:focus-visible + .switch-track {
          box-shadow: 0 0 0 3px rgba(106,153,78,0.25);
        }
        .switch input:disabled + .switch-track {
          opacity: 0.5; cursor: not-allowed;
        }
        .notif-status-pill {
          font-family: var(--font-ui, system-ui, sans-serif);
          font-size: 12px; font-weight: 500;
          padding: 4px 10px; border-radius: 999px;
          background: var(--surface-2, #f2e8cf);
          color: var(--ink-3, #7c7562);
          white-space: nowrap;
        }
        .notif-cats-toggle {
          width: 100%; display: flex; align-items: center; justify-content: space-between;
          padding: 12px 0; border: 0; background: none; cursor: pointer;
          font-family: var(--font-ui, system-ui, sans-serif);
          font-size: 13.5px; font-weight: 600; color: var(--primary-dark, #386641);
          border-top: 1px solid var(--hairline, rgba(31,29,24,0.08));
        }
        .notif-cats-toggle:hover { opacity: 0.85; }
        .notif-cats-meta {
          font-size: 12px; font-weight: 400; color: var(--ink-3, #7c7562);
          display: inline-flex; align-items: center; gap: 6px;
        }
        .notif-cats-list[hidden] { display: none; }
        .notif-cats-list {
          border-top: 1px solid var(--hairline, rgba(31,29,24,0.08));
        }

        /* ---- Buttons ---- */
        .btn {
          display: inline-flex; align-items: center; justify-content: center; gap: 8px;
          font-family: var(--font-ui, system-ui, sans-serif);
          font-size: 13.5px; font-weight: 500;
          padding: 10px 18px; border-radius: var(--r-sm, 8px);
          border: 1px solid transparent; cursor: pointer;
          transition: background var(--dur-1, 160ms), color var(--dur-1, 160ms), border-color var(--dur-1, 160ms), transform var(--dur-1, 160ms);
        }
        .btn:active:not(:disabled) { transform: scale(var(--press-scale, 0.97)); }
        .btn-primary { background: var(--primary, #6a994e); color: #fff; }
        .btn-primary:hover, .btn-primary:active { background: var(--primary-dark, #386641); }
        .btn-primary:disabled { opacity: 0.5; cursor: not-allowed; }
        .btn-ghost {
          background: var(--surface-1, #fff); color: var(--ink, #1f1d18);
          border-color: var(--hairline-strong, rgba(31,29,24,0.2));
        }
        .btn-ghost:hover, .btn-ghost:active { background: var(--surface-2, #f2e8cf); }
        .btn-quiet {
          background: transparent; color: var(--ink-3, #7c7562);
          border-color: transparent;
        }
        .btn-quiet:hover, .btn-quiet:active {
          color: var(--secondary-dark, #9a3a3c);
          background: color-mix(in oklab, var(--secondary, #bc4749) 8%, transparent);
        }
        .btn-danger-ghost {
          background: transparent; color: var(--secondary-dark, #9a3a3c);
          border-color: color-mix(in oklab, var(--secondary, #bc4749) 30%, transparent);
        }
        .btn-danger-ghost:hover, .btn-danger-ghost:active {
          background: color-mix(in oklab, var(--secondary, #bc4749) 8%, transparent);
        }

        /* ---- Footer ---- */
        .profile-foot {
          margin-top: auto;
          padding: 14px 40px;
          background: var(--surface-2, #f2e8cf);
          border-radius: var(--r-lg, 16px) var(--r-lg, 16px) var(--r-xl, 20px) var(--r-xl, 20px);
          display: flex; justify-content: space-between; align-items: center; gap: 12px;
        }

        /* ---- Inline error / success ---- */
        .feedback {
          font-family: var(--font-mono, monospace);
          font-size: 11px; padding: 10px 14px;
          border-radius: var(--r-sm, 8px); display: none;
        }
        .feedback.err {
          background: color-mix(in oklab, var(--secondary, #bc4749) 8%, white);
          color: var(--secondary-dark, #9a3a3c);
          border: 1px solid color-mix(in oklab, var(--secondary, #bc4749) 20%, white);
        }
        .feedback.ok {
          background: color-mix(in oklab, var(--primary, #6a994e) 8%, white);
          color: var(--primary-dark, #386641);
          border: 1px solid color-mix(in oklab, var(--primary, #6a994e) 20%, white);
        }
        .feedback.visible { display: block; }

        /* ---- Password-only / google-only notice ---- */
        .google-notice {
          font-family: var(--font-ui, system-ui, sans-serif);
          font-size: 13.5px; color: var(--ink-3, #7c7562);
          background: var(--surface-2, #f2e8cf);
          padding: 14px 16px; border-radius: var(--r-sm, 8px);
          border: 1px solid var(--hairline, rgba(31,29,24,0.08));
        }

        @media (max-width: 560px) {
          .profile-body { padding: 20px 18px 24px; }
          .profile-foot {
            padding: 14px 18px;
            border-radius: 0;
            flex-wrap: wrap;
          }
          .field input, .field textarea { font-size: 16px; }
          .btn, .pref button { min-height: 44px; }
          .grid2 { grid-template-columns: 1fr; }
          .pref { grid-template-columns: 1fr; gap: 10px; }
          .pref button { justify-self: start; }
        }
      </style>

      <!-- Details panel -->
      <div class="profile-body" data-panel="details">
        <section class="section">
          <h4 class="section-title">עליי</h4>
          <div class="stack">
            <div class="grid2">
              <div class="field">
                <label>שם תצוגה</label>
                <input type="text" id="display-name" />
              </div>
              <div class="field">
                <label>כתובת מייל</label>
                <input type="email" id="profile-email" readonly />
              </div>
            </div>
            <div class="field">
              <label>קצת עליי</label>
              <textarea id="profile-bio"></textarea>
              <span class="hint">מוצג עם הצעות המתכון שלך. עד 160 תווים.</span>
            </div>
            <span class="feedback" id="details-feedback"></span>
          </div>
        </section>

        <section class="section" id="notifications-section">
          <h4 class="section-title">התראות</h4>
          <div id="notifications-master-row"></div>
          <button
            type="button"
            class="notif-cats-toggle"
            id="notif-cats-toggle"
            aria-expanded="false"
          >
            <span>התאמת סוגי התראות</span>
            <span class="notif-cats-meta">
              <span id="notif-cats-count"></span>
              <span id="notif-cats-chevron" aria-hidden="true">▾</span>
            </span>
          </button>
          <div class="notif-cats-list" id="notif-cats-list" hidden></div>
          <span class="feedback" id="notif-feedback" style="margin-top:8px;"></span>
        </section>
      </div>

      <!-- Avatar panel -->
      <div class="profile-body" data-panel="avatar" hidden>
        <section class="section">
          <div class="builder-skeleton" id="builder-skeleton" aria-busy="true" aria-label="טוען את עורך האווטאר">
            <div class="sk-top">
              <span class="sk sk-preview"></span>
              <span class="sk-actions"><span class="sk sk-btn"></span><span class="sk sk-btn"></span></span>
            </div>
            <div class="sk-chips">${'<span class="sk sk-chip"></span>'.repeat(8)}</div>
            <div class="sk-tiles">${'<span class="sk sk-tile"></span>'.repeat(10)}</div>
          </div>
          <avatar-builder id="avatar-builder" hidden></avatar-builder>
          <span class="feedback" id="avatar-feedback" style="margin-top:12px;"></span>
        </section>
      </div>

      <!-- Security panel -->
      <div class="profile-body" data-panel="security" hidden>

        <section class="section">
          <h4 class="section-title">סיסמה</h4>
          <div id="pw-section"></div>
        </section>

        <section class="section">
          <h4 class="section-title">חשבונות מחוברים</h4>
          <div id="providers-section"></div>
        </section>

        <section class="section">
          <h4 class="section-title danger">אזור מסוכן</h4>
          <div class="pref">
            <div>
              <p class="t">מחיקת חשבון</p>
              <p class="d">המתכונים שפורסמו בספר יישארו בו; המתכונים ששמרת לא יישמרו והחשבון יוסר.</p>
            </div>
            <button class="btn btn-danger-ghost" type="button" id="delete-account-btn">מחק חשבון</button>
          </div>
        </section>
      </div>

      <!-- Footer -->
      <div class="profile-foot">
        <button class="btn btn-quiet" type="button" id="signout-btn">התנתק</button>
        <button class="btn btn-primary" type="button" id="my-meal-btn">הארוחה שלי</button>
      </div>

      <!-- Confirmation modal for delete account -->
      <confirmation-modal id="delete-confirm"></confirmation-modal>
      <!-- Leaving with unsaved avatar changes -->
      <confirmation-modal id="leave-confirm"></confirmation-modal>
    `;
  }

  setupEventListeners() {
    this.shadowRoot.getElementById('my-meal-btn').addEventListener('click', async () => {
      // Leaving the profile like the ✕ does (asks about unsaved avatar changes); navigate only
      // once it's closed and its back-button history entry is gone.
      const closed = await this.closest('auth-controller')?.closeModal({ byUser: true });
      if (closed === false) return;
      if (window.spa?.router) window.spa.router.navigate('/my-meal');
      else window.location.hash = '/my-meal';
    });
    this.shadowRoot
      .getElementById('signout-btn')
      .addEventListener('click', () => this._handleSignout());
    this.shadowRoot
      .getElementById('delete-account-btn')
      .addEventListener('click', () => this._confirmDeleteAccount());

    this.shadowRoot
      .getElementById('display-name')
      .addEventListener('blur', () => this._autoSaveDetails());
    this.shadowRoot
      .getElementById('profile-bio')
      .addEventListener('blur', () => this._autoSaveDetails());

    this.shadowRoot.getElementById('notif-cats-toggle')?.addEventListener('click', () => {
      const list = this.shadowRoot.getElementById('notif-cats-list');
      const toggle = this.shadowRoot.getElementById('notif-cats-toggle');
      const chevron = this.shadowRoot.getElementById('notif-cats-chevron');
      if (!list || !toggle) return;
      const expanded = list.hidden;
      list.hidden = !expanded;
      toggle.setAttribute('aria-expanded', String(expanded));
      if (chevron) chevron.textContent = expanded ? '▴' : '▾';
    });
  }

  showPanel(panelName) {
    this._activePanel = panelName;
    this.shadowRoot.querySelectorAll('[data-panel]').forEach((el) => {
      el.hidden = el.dataset.panel !== panelName;
    });

    if (panelName === 'details') this._populateDetails();
    if (panelName === 'avatar') {
      this._loadBuilder();
    }
    if (panelName === 'security') this._populateSecurity();
  }

  resetState() {
    this._populateDetails();
    const avatarUrl = authService.getCurrentAvatarUrl();
    if (avatarUrl) this.selectedAvatarUrl = avatarUrl;
  }

  // ---- Details panel ----

  _populateDetails() {
    const user = authService.getCurrentUser();
    if (!user) return;

    const nameEl = this.shadowRoot.getElementById('display-name');
    const emailEl = this.shadowRoot.getElementById('profile-email');
    const bioEl = this.shadowRoot.getElementById('profile-bio');

    if (nameEl) nameEl.value = user.displayName || '';
    if (emailEl) emailEl.value = user.email || '';
    if (bioEl) bioEl.value = authService._userData?.bio || '';
    this._populateNotifications();
  }

  async _populateNotifications() {
    const user = authService.getCurrentUser();
    if (!user) return;

    const masterContainer = this.shadowRoot.getElementById('notifications-master-row');
    const catsList = this.shadowRoot.getElementById('notif-cats-list');
    const catsCount = this.shadowRoot.getElementById('notif-cats-count');
    if (!masterContainer || !catsList) return;

    const role = authService._userData?.role || 'user';
    const prefs = normalizeNotificationPrefs(authService._userData?.notificationPrefs);
    const categories = getVisibleNotificationCategories(role);

    const updateCount = (currentPrefs) => {
      if (!catsCount) return;
      const active = categories.filter((c) => Boolean(currentPrefs[c.key])).length;
      catsCount.textContent = `${active}/${categories.length} פעילים`;
    };
    updateCount(prefs);

    // 1. Browser push master toggle row
    await notificationService.init();
    const status = await notificationService.getStatus();

    const isEnabled = status === 'granted-registered';
    const isDenied = status === 'denied';
    const isUnsupported = status === 'unsupported';

    const masterTitle = isEnabled
      ? 'התראות דפדפן פעילות במכשיר זה'
      : isDenied
        ? 'התראות דפדפן חסומות'
        : isUnsupported
          ? 'התראות דפדפן אינן נתמכות כאן'
          : 'הפעלת התראות בדפדפן זה';

    const masterDesc = isDenied
      ? 'אפשרו התראות בהגדרות הדפדפן כדי לקבל עדכונים כאן.'
      : isUnsupported
        ? 'ניתן עדיין לנהל כאן את העדפות ההתראות שלך לשאר המכשירים.'
        : 'קבלו עדכונים ישירות בדפדפן (בנוסף לאפליקציה בטלפון).';

    masterContainer.innerHTML = `
      <div class="pref">
        <div>
          <p class="t">${masterTitle}</p>
          <p class="d">${masterDesc}</p>
        </div>
        ${
          isDenied || isUnsupported
            ? `<span class="notif-status-pill">${isDenied ? 'חסום בדפדפן' : 'לא נתמך'}</span>`
            : `<label class="switch" aria-label="${masterTitle}">
                <input type="checkbox" role="switch" id="web-push-master-toggle" ${isEnabled ? 'checked' : ''} />
                <span class="switch-track"></span>
              </label>`
        }
      </div>
    `;

    const masterToggle = masterContainer.querySelector('#web-push-master-toggle');
    if (masterToggle) {
      masterToggle.addEventListener('change', async () => {
        masterToggle.disabled = true;
        try {
          if (masterToggle.checked) {
            const res = await notificationService.requestPermissionAndRegister(user.uid);
            if (res.ok) {
              this._flashFeedback('notif-feedback', 'ok', '✓ התראות הופעלו בדפדפן זה');
            } else {
              masterToggle.checked = false;
              this._showFeedback(
                'notif-feedback',
                'err',
                res.reason === 'denied'
                  ? 'הדפדפן חסם את ההתראות. יש לאפשר בהגדרות הדפדפן.'
                  : 'הפעלת ההתראות לא אושרה.',
              );
            }
          } else {
            await notificationService.unregisterCurrentDevice(user.uid);
            this._flashFeedback('notif-feedback', 'ok', '✓ התראות כובו בדפדפן זה');
          }
          await this._populateNotifications();
        } catch {
          masterToggle.checked = !masterToggle.checked;
          this._showFeedback('notif-feedback', 'err', 'העדכון נכשל. נסו שוב.');
        } finally {
          masterToggle.disabled = false;
        }
      });
    }

    // 2. Per-category preference switches
    catsList.innerHTML = categories
      .map(
        (cat) => `
      <div class="pref">
        <div>
          <p class="t">${cat.title}</p>
          <p class="d">${cat.subtitle}</p>
        </div>
        <label class="switch" aria-label="${cat.title}">
          <input type="checkbox" role="switch" data-notif-cat="${cat.key}" ${prefs[cat.key] ? 'checked' : ''} />
          <span class="switch-track"></span>
        </label>
      </div>
    `,
      )
      .join('');

    const currentPrefs = { ...prefs };
    catsList.querySelectorAll('input[data-notif-cat]').forEach((input) => {
      input.addEventListener('change', async () => {
        const key = input.dataset.notifCat;
        const prevVal = currentPrefs[key];
        currentPrefs[key] = input.checked;
        updateCount(currentPrefs);
        input.disabled = true;
        try {
          await UserService.update(user.uid, { notificationPrefs: { ...currentPrefs } });
          if (authService._userData) {
            authService._userData.notificationPrefs = { ...currentPrefs };
          }
          this._flashFeedback('notif-feedback', 'ok', '✓ נשמר');
        } catch {
          currentPrefs[key] = prevVal;
          input.checked = prevVal;
          updateCount(currentPrefs);
          this._showFeedback('notif-feedback', 'err', 'שמירת ההעדפה נכשלה. נסו שוב.');
        } finally {
          input.disabled = false;
        }
      });
    });
  }

  async _autoSaveDetails() {
    const displayName = this.shadowRoot.getElementById('display-name')?.value.trim();
    const bio = this.shadowRoot.getElementById('profile-bio')?.value.trim();
    const updates = {};
    if (displayName) updates.displayName = displayName;
    updates.bio = bio ?? '';
    if (Object.keys(updates).length === 0) return;
    try {
      await authService.updateProfile(updates);
      this._flashFeedback('details-feedback', 'ok', '✓ נשמר');
    } catch (error) {
      this._showFeedback('details-feedback', 'err', error.message || 'השמירה נכשלה. נסה שנית.');
    }
  }

  // ---- Leaving the profile ----

  /**
   * Called before the profile closes (back button, ✕, Escape, backdrop, "my meal"). If the
   * avatar builder has unsaved changes, asks first.
   * @returns {Promise<boolean>} true to close (unsaved changes are dropped), false to stay
   */
  confirmClose() {
    const builder = this.shadowRoot.getElementById('avatar-builder');
    if (!builder?.hasUnsavedChanges) return Promise.resolve(true);
    if (this._pendingClose) return this._pendingClose; // already asking (e.g. Escape twice)
    const dialog = this.shadowRoot.getElementById('leave-confirm');
    this._pendingClose = new Promise((resolve) => {
      const listening = new AbortController();
      const answer = (close) => {
        if (listening.signal.aborted) return;
        listening.abort();
        if (close) builder.discardChanges();
        this._pendingClose = null;
        resolve(close);
      };
      const { signal } = listening;
      dialog.addEventListener('confirm-approved', () => answer(true), { signal });
      dialog.addEventListener('confirm-rejected', () => answer(false), { signal });
      // Dismissed (✕/Escape/backdrop) = keep editing. The dialog closes before it reports a
      // choice, so let a choice arrive first.
      dialog.addEventListener('modal-closed', () => setTimeout(() => answer(false)), { signal });
      dialog.confirm(
        'השינויים באווטאר לא נשמרו ויאבדו.',
        'לסגור בלי לשמור?',
        'סגור בלי לשמור',
        'המשך לערוך',
      );
    });
    return this._pendingClose;
  }

  // ---- Avatar panel ----

  // The builder starts from the user's saved choices (users/{uid}.avatarConfig).
  async _loadBuilder() {
    const builder = this.shadowRoot.getElementById('avatar-builder');
    const skeleton = this.shadowRoot.getElementById('builder-skeleton');
    try {
      // The builder brings the avatar artwork library; the skeleton covers the download.
      await import('../avatar-builder/avatar-builder.js');
    } catch (error) {
      console.error('Error loading avatar builder:', error);
      this._showFeedback(
        'avatar-feedback',
        'err',
        'טעינת עורך האווטאר נכשלה. בדוק את החיבור ונסה שנית.',
      );
      return;
    }
    skeleton.hidden = true;
    builder.hidden = false;
    if (!builder._profileBound) {
      builder._profileBound = true;
      builder.addEventListener('avatar-builder-save', (e) =>
        this._saveBuiltAvatar(builder, e.detail),
      );
      builder.addEventListener('avatar-builder-generate', (e) =>
        this._generateStyledAvatar(builder, e.detail),
      );
      builder.addEventListener('avatar-builder-save-generated', (e) =>
        this._saveGeneratedAvatar(builder, e.detail),
      );
      builder.addEventListener('avatar-builder-remove-custom', () =>
        this._removeCustomAvatar(builder),
      );
    }
    // Read the avatar fresh on every visit: the profile may have been created before this
    // user signed in, or for another user who has since signed out.
    this.selectedAvatarUrl = authService.getCurrentAvatarUrl();
    const uid = authService.getCurrentUser()?.uid;
    const role = authService.getCurrentRole?.() || authService._userData?.role || 'user';
    builder._uid = uid;
    builder.canGenerateFromPhoto = role === 'approved' || role === 'manager';
    builder.customAvatarUrl = authService._userData?.customAvatarUrl || null;
    builder.avatarUrl = this.selectedAvatarUrl;
  }

  async _saveBuiltAvatar(builder, detail) {
    const user = authService.getCurrentUser();
    const url = detail?.avatarUrl;
    if (!user || !url) return;
    const prevUrl = this.selectedAvatarUrl;
    try {
      await authService.updateProfile({ avatarUrl: url });
      this.selectedAvatarUrl = url;
      builder.markSaved(url, authService._userData?.customAvatarUrl);
      this._flashFeedback('avatar-feedback', 'ok', '✓ האווטאר עודכן');
    } catch (error) {
      console.error('Error saving curated avatar:', error);
      builder.markSaved(prevUrl, authService._userData?.customAvatarUrl);
      this._showFeedback('avatar-feedback', 'err', 'שמירת האווטאר נכשלה. נסה שנית.');
    }
  }

  async _generateStyledAvatar(builder, detail) {
    try {
      const { generateStyledAvatarFromFile } =
        await import('../../../js/services/users/avatar-gen-service.js');
      const result = await generateStyledAvatarFromFile({
        file: detail.file,
        options: detail.options,
      });
      builder.setGeneratedPreview(result);
    } catch (error) {
      console.error('Error generating styled avatar:', error);
      builder.setGenerateError(
        error?.message ||
          'לא הצלחנו ליצור אווטאר מהתמונה הזו. נסו תמונה ברורה יותר של הפנים בתאורה טובה.',
      );
    }
  }

  async _saveGeneratedAvatar(builder, detail) {
    const user = authService.getCurrentUser();
    if (!user || !detail?.base64) return;
    try {
      const { generatedAvatarToPngBlob } =
        await import('../../../js/services/users/avatar-gen-service.js');
      const blob = await generatedAvatarToPngBlob(detail.base64, detail.mimeType);
      const url = await UserService.uploadAvatarImage(user.uid, blob);
      await authService.updateProfile({ avatarUrl: url, customAvatarUrl: url });
      this.selectedAvatarUrl = url;
      builder.markSaved(url, url);
      this._flashFeedback('avatar-feedback', 'ok', '✓ האווטאר האישי נשמר');
    } catch (error) {
      console.error('Error saving generated avatar:', error);
      builder.setGenerateError('שמירת האווטאר נכשלה. נסו שנית.');
    }
  }

  async _removeCustomAvatar(builder) {
    const user = authService.getCurrentUser();
    const customUrl = authService._userData?.customAvatarUrl;
    if (!user || !customUrl) {
      builder.setBusy(false);
      return;
    }
    const wasActive = this.selectedAvatarUrl === customUrl;
    try {
      const updates = { customAvatarUrl: null };
      if (wasActive) updates.avatarUrl = null;
      await authService.updateProfile(updates);
      if (wasActive) this.selectedAvatarUrl = null;
      builder.markSaved(this.selectedAvatarUrl, null);
      this._flashFeedback('avatar-feedback', 'ok', '✓ האווטאר האישי הוסר');
    } catch (error) {
      console.error('Error removing custom avatar:', error);
      builder.setBusy(false);
      this._showFeedback('avatar-feedback', 'err', 'הסרת האווטאר נכשלה. נסו שנית.');
    }
  }

  // ---- Security panel ----

  _populateSecurity() {
    this._renderPasswordSection();
    this._renderProviders();
  }

  _renderPasswordSection() {
    const container = this.shadowRoot.getElementById('pw-section');
    const user = authService.getCurrentUser();
    const hasPassword = user?.providerData?.some((p) => p.providerId === 'password');

    if (!hasPassword) {
      container.innerHTML = `
        <p class="google-notice">
          החשבון שלך משתמש ב-Google Sign-In — אימות בסיסמה אינו מופעל.
        </p>
      `;
      return;
    }

    container.innerHTML = `
      <div class="stack">
        <div class="field">
          <label>סיסמה נוכחית</label>
          <input type="password" id="current-pw" placeholder="••••••••" />
        </div>
        <div class="grid2">
          <div class="field">
            <label>סיסמה חדשה</label>
            <input type="password" id="new-pw" />
          </div>
          <div class="field">
            <label>אימות</label>
            <input type="password" id="confirm-pw" />
          </div>
        </div>
        <span class="feedback" id="pw-feedback"></span>
        <button class="btn btn-ghost" type="button" id="update-pw-btn" style="width:auto;align-self:flex-start;">
          עדכן סיסמה
        </button>
      </div>
    `;

    this.shadowRoot
      .getElementById('update-pw-btn')
      .addEventListener('click', () => this._handlePasswordUpdate());
  }

  async _handlePasswordUpdate() {
    const current = this.shadowRoot.getElementById('current-pw').value;
    const newPw = this.shadowRoot.getElementById('new-pw').value;
    const confirm = this.shadowRoot.getElementById('confirm-pw').value;

    if (!current || !newPw || !confirm) {
      this._showFeedback('pw-feedback', 'err', 'יש למלא את כל שדות הסיסמה.');
      return;
    }
    if (newPw !== confirm) {
      this._showFeedback('pw-feedback', 'err', 'הסיסמאות החדשות אינן תואמות.');
      return;
    }

    const btn = this.shadowRoot.getElementById('update-pw-btn');
    btn.disabled = true;
    btn.textContent = 'מעדכן...';

    try {
      const authController = this.closest('auth-controller');
      await authController.updatePassword(current, newPw);
      this._showFeedback('pw-feedback', 'ok', 'הסיסמה עודכנה בהצלחה.');
      this.shadowRoot.getElementById('current-pw').value = '';
      this.shadowRoot.getElementById('new-pw').value = '';
      this.shadowRoot.getElementById('confirm-pw').value = '';
    } catch (error) {
      this._showFeedback('pw-feedback', 'err', authErrorMessage(error, 'עדכון הסיסמה נכשל.'));
    } finally {
      btn.disabled = false;
      btn.textContent = 'עדכן סיסמה';
    }
  }

  _renderProviders() {
    const container = this.shadowRoot.getElementById('providers-section');
    const user = authService.getCurrentUser();
    const providers = user?.providerData || [];

    const googleLinked = providers.some((p) => p.providerId === 'google.com');
    const googleEmail = providers.find((p) => p.providerId === 'google.com')?.email || '';
    const isOnlyProvider = googleLinked && providers.length === 1;

    container.innerHTML = `
      <div class="pref" id="google-pref">
        <div>
          <p class="t">Google${googleEmail ? ` · ${googleEmail}` : ''}</p>
          <p class="d">${
            googleLinked
              ? isOnlyProvider
                ? 'לא ניתן לנתק — אין שיטת כניסה נוספת'
                : 'מחובר'
              : 'לא מחובר'
          }</p>
        </div>
        ${
          isOnlyProvider
            ? ''
            : `<button class="btn ${googleLinked ? 'btn-quiet' : 'btn-ghost'}" type="button" id="google-link-btn" style="width:auto;">
              ${googleLinked ? 'נתק' : 'חבר'}
            </button>`
        }
      </div>
      <span class="feedback" id="providers-feedback"></span>
    `;

    this.shadowRoot.getElementById('google-link-btn')?.addEventListener('click', async () => {
      const btn = this.shadowRoot.getElementById('google-link-btn');
      btn.disabled = true;
      try {
        const authController = this.closest('auth-controller');
        if (googleLinked) {
          await authController.unlinkProvider('google.com');
        } else {
          await authController.linkWithGoogle();
        }
        this._renderProviders();
        this._showFeedback(
          'providers-feedback',
          'ok',
          googleLinked ? 'חשבון Google נותק.' : 'חשבון Google חובר.',
        );
      } catch (error) {
        this._showFeedback(
          'providers-feedback',
          'err',
          authErrorMessage(error, 'הפעולה נכשלה. נסה שנית.'),
        );
        btn.disabled = false;
      }
    });
  }

  // ---- Delete account ----

  _confirmDeleteAccount() {
    const confirmModal = this.shadowRoot.getElementById('delete-confirm');
    confirmModal.confirm(
      'למחוק את החשבון שלך?',
      'המתכונים שפורסמו בספר יישארו בו. החשבון והמתכונים ששמרת יוסרו לצמיתות.',
      'מחק חשבון',
      'שמור את חשבוני',
    );
    confirmModal.addEventListener('confirm-approved', () => this._handleDeleteAccount(), {
      once: true,
    });
  }

  async _handleDeleteAccount() {
    const btn = this.shadowRoot.getElementById('delete-account-btn');
    btn.disabled = true;
    try {
      const authController = this.closest('auth-controller');
      await authController.handleDeleteAccount();
    } catch (error) {
      btn.disabled = false;
      console.error('Delete account error:', error);
    }
  }

  // ---- Sign out ----

  async _handleSignout() {
    const btn = this.shadowRoot.getElementById('signout-btn');
    btn.disabled = true;
    btn.textContent = 'מתנתק...';
    try {
      const authController = this.closest('auth-controller');
      await authController.handleLogout();
      this.closest('auth-content')?.showAuthForms();
      authController.closeModal();
    } catch (error) {
      console.error('Sign out error:', error);
    } finally {
      btn.disabled = false;
      btn.textContent = 'התנתק';
    }
  }

  // ---- Helpers ----

  _showFeedback(id, type, msg) {
    const el = this.shadowRoot.getElementById(id);
    if (!el) return;
    el.textContent = msg;
    el.className = `feedback ${type} visible`;
  }

  _flashFeedback(id, type, msg) {
    this._showFeedback(id, type, msg);
    clearTimeout(this._flashTimer);
    this._flashTimer = setTimeout(() => {
      const el = this.shadowRoot.getElementById(id);
      if (el) el.className = 'feedback';
    }, 2000);
  }

  reset() {}
}

customElements.define('user-profile', UserProfile);
