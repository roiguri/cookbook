import authService from '../../js/services/auth/auth-service.js';
import {
  IMPORT_JOB_STATUS,
  ImportJobsService,
} from '../../js/services/recipes/import-jobs-service.js';
import { RecipeService } from '../../js/services/recipes/recipe-service.js';
import { RecipeShareService } from '../../js/services/recipes/recipe-share-service.js';
import { RecipeSubmissionService } from '../../js/services/recipes/recipe-submission-service.js';
import favoritesService from '../../js/services/users/favorites-service.js';
import notificationService from '../../js/services/users/notification-service.js';
import { AppConfig } from '../../js/config/app-config.js';
import { icons } from '../../js/icons.js';
import { buildLibraryViews, LIBRARY_VIEW } from '../../js/utils/recipes/library-views.js';
import { attachScrollFades } from '../../js/utils/scroll-fades.js';
import { RecipeListController } from '../../lib/collections/recipe-list/recipe-list-controller.js';
import { showToast } from '../../lib/notifications/toast-notification/toast-notification.js';
import '../../styles/pages/categories-spa.css';
import '../../styles/pages/my-recipes-spa.css';

const VIEWS = {
  [LIBRARY_VIEW.ALL]: {
    lede: 'המתכונים שכתבתם והמתכונים ששמרתם מהספר המשפחתי, במקום אחד.',
    emptyTitle: 'הספרייה עדיין ריקה',
    emptyText: 'כתבו מתכון משלכם, או שמרו מתכון מהספר המשפחתי בלחיצה על הלב.',
  },
  [LIBRARY_VIEW.MINE]: {
    lede: 'מתכונים שכתבתם: פרטיים, טיוטות, לנסות, ואלה שפורסמו בספר המשפחתי.',
    emptyTitle: 'עוד לא כתבתם מתכונים',
    emptyText: 'כתבו מתכון משלכם, או ייבאו אחד מקישור או מתמונה.',
  },
  [LIBRARY_VIEW.DRAFTS]: {
    lede: 'מתכונים פרטיים ששמרתם לפני שהשלמתם את כל הפרטים.',
    emptyTitle: 'אין כרגע טיוטות',
    emptyText: 'מתכונים חלקיים שתשמרו באופן פרטי יופיעו כאן להשלמה מאוחרת.',
  },
  [LIBRARY_VIEW.SAVED]: {
    lede: 'מתכונים ששמרתם בלחיצה על הלב.',
    emptyTitle: 'עוד לא שמרתם מתכונים',
    emptyText: 'לחצו על הלב בכרטיס של מתכון כדי לשמור אותו כאן.',
    toBook: true,
  },
  [LIBRARY_VIEW.SHARED]: {
    lede: 'מתכונים פרטיים שבני המשפחה שיתפו איתכם. תמיד תראו את הגרסה העדכנית שלהם.',
    emptyTitle: 'עוד לא שיתפו איתכם מתכונים',
    emptyText: 'כשמישהו מהמשפחה ישתף איתכם מתכון פרטי, הוא יופיע כאן.',
    toBook: true,
  },
  [LIBRARY_VIEW.TO_TRY]: {
    lede: 'מתכונים ששמרתם ועוד לא ניסיתם. אחרי שתנסו, סמנו אותם כנבדקים.',
    emptyTitle: 'אין כאן מתכונים לנסות',
    emptyText:
      'מצאתם מתכון באתר, בספר או על פתק? הוסיפו אותו בטופס המתכון החדש — אפשר לייבא מקישור או מתמונה — והוא יחכה כאן עד שתנסו.',
  },
};

// `?view=`; "all" when absent or unknown.
function viewFromParams(params) {
  return Object.values(LIBRARY_VIEW).includes(params?.view) ? params.view : LIBRARY_VIEW.ALL;
}

/**
 * הספרייה שלי — everything that's the reader's: the recipes they wrote and the
 * recipes they saved (the heart), and private recipes family shared with them,
 * with scope chips: all · mine · saved · shared with me · to try.
 *
 * The list itself is the Categories list (RecipeListController + the same
 * filter, grid and cards); this page supplies the data source, the chips and
 * the empty state. Approved family and managers see all chips ("shared with
 * me" only when something is shared); plain users (no recipes of their own, and
 * nothing can be shared with them) see what they saved.
 */
export default {
  async render() {
    const response = await fetch(new URL('./my-recipes-page.html', import.meta.url));
    if (!response.ok) {
      throw new Error(`Failed to load my library template: ${response.status}`);
    }
    return await response.text();
  },

  async mount(container, params) {
    const user = await authService.waitForAuth();
    if (!user) {
      this.redirectToHome();
      return;
    }
    const role = await authService.getCurrentUserRole();
    this.hasOwnRecipes = role === 'approved' || role === 'manager';

    await this.importComponents();
    this.container = container;
    this.view = this.hasOwnRecipes ? viewFromParams(params) : LIBRARY_VIEW.SAVED;
    this.counts = {};
    this.renderStaticParts();

    this.list = new RecipeListController({
      loadRecipes: (args) => this.loadRecipes(args),
      onRecipesLoaded: () => this.updateEmptyState(),
      onUrlChanged: (state) => this.updateURL(state),
      context: 'My library page',
    });
    this.list.init({
      category: params?.category,
      searchQuery: params?.q,
      favoritesOnly: params?.favorites === 'true',
    });
    this.applyView();

    this.onMarkTested = (event) => this.markTested(event.detail.recipeId);
    container
      .querySelector('#recipe-presentation-grid')
      ?.addEventListener('recipe-mark-tested', this.onMarkTested);

    this.setupChipFades();

    // Saving or un-saving a recipe changes what the library holds.
    this.onFavoriteChanged = () => this.list?.reloadAndDisplay();
    document.addEventListener('recipe-favorite-changed', this.onFavoriteChanged);

    this.authUnsubscribe = authService.addAuthObserver(({ user: current }) => {
      if (!current) this.redirectToHome();
    });

    if (this.hasOwnRecipes) {
      this.setupImportInbox(user);
      void this.setupPushOptInBanner(user);
    }

    await this.list.start();
  },

  // The overlay stays until the first load: the counts, the "shared with me"
  // chip and the cards appear together, with no "no recipes" flash before them.
  async waitForReady(container) {
    const filter = container.querySelector('#unified-filter');
    if (filter?.waitForReady) await filter.waitForReady();
    await this.list?.firstLoad;
  },

  async unmount() {
    this.list?.stop();
    this.list = null;
    this.chipFadesCleanup?.();
    this.chipFadesCleanup = null;
    if (this.onFavoriteChanged) {
      document.removeEventListener('recipe-favorite-changed', this.onFavoriteChanged);
      this.onFavoriteChanged = null;
    }
    if (this.authUnsubscribe) {
      this.authUnsubscribe();
      this.authUnsubscribe = null;
    }
    if (this.importJobsUnsubscribe) {
      this.importJobsUnsubscribe();
      this.importJobsUnsubscribe = null;
    }
  },

  getTitle() {
    return AppConfig.getPageTitle('הספרייה שלי');
  },

  getMeta() {
    return {
      description: 'הספרייה שלי — המתכונים שלי והמתכונים ששמרתי',
      keywords: 'מתכונים, ספרייה',
    };
  },

  async handleRouteChange(params) {
    if (!this.list) return;
    const view = this.hasOwnRecipes ? viewFromParams(params) : LIBRARY_VIEW.SAVED;
    if (view === this.view) {
      await this.list.applyState({
        category: params?.category || 'all',
        searchQuery: params?.q || '',
        favoritesOnly: params?.favorites === 'true',
      });
      return;
    }

    // Switching scope: a fresh list for the other view, filters as in the URL.
    this.view = view;
    this.list.currentCategory = params?.category || 'all';
    this.list.currentSearchQuery = params?.q || '';
    this.list.filter?.setSearchQuery(this.list.currentSearchQuery);
    this.applyView();
    await this.list.reloadAndDisplay();
    if (window.updateActiveNavigation) window.updateActiveNavigation();
  },

  async importComponents() {
    await Promise.all([
      import('../../lib/recipes/recipe-card/recipe-card.js'),
      import('../../lib/collections/unified-recipe-filter/unified-recipe-filter.js'),
      import('../../lib/collections/recipe-grid/recipe-presentation-grid.js'),
      import('../../lib/modals/confirmation_modal/confirmation_modal.js'),
    ]);
  },

  setupImportInbox(user) {
    this.importJobs = [];
    this.importJobsUnsubscribe = ImportJobsService.subscribeJobs(
      user.uid,
      (jobs) => {
        this.importJobs = Array.isArray(jobs) ? jobs : [];
        this.renderImportInbox(user.uid);
      },
      () => {
        // Non-fatal: keep library usable if inbox subscription errors
      },
    );
  },

  renderImportInbox(uid) {
    const section = this.container?.querySelector('#mr-import-inbox');
    const listEl = this.container?.querySelector('#mr-import-inbox-list');
    if (!section || !listEl) return;

    const priority = {
      [IMPORT_JOB_STATUS.READY]: 0,
      [IMPORT_JOB_STATUS.PROCESSING]: 1,
      [IMPORT_JOB_STATUS.QUEUED]: 2,
      [IMPORT_JOB_STATUS.FAILED]: 3,
    };
    const sorted = [...(this.importJobs || [])].sort(
      (a, b) => (priority[a.status] ?? 9) - (priority[b.status] ?? 9),
    );

    if (sorted.length === 0) {
      section.hidden = true;
      listEl.innerHTML = '';
      return;
    }

    section.hidden = false;
    listEl.classList.toggle('mr-import-inbox__list--multi', sorted.length > 1);
    listEl.innerHTML = '';

    for (const job of sorted) {
      const isReady = job.status === IMPORT_JOB_STATUS.READY;
      const isFailed = job.status === IMPORT_JOB_STATUS.FAILED;
      const isWorking =
        job.status === IMPORT_JOB_STATUS.QUEUED || job.status === IMPORT_JOB_STATUS.PROCESSING;

      const title =
        isReady && job.extractedData?.name
          ? job.extractedData.name
          : job.sourceDomain ||
            (job.mode === 'image'
              ? 'מתכון מתמונה'
              : job.mode === 'video'
                ? 'מתכון מסרטון'
                : 'מתכון מקישור');

      const subtitle = isReady
        ? job.sourceDomain
          ? `מוכן לסקירה · ${job.sourceDomain}`
          : 'מוכן לסקירה ושמירה'
        : job.status === IMPORT_JOB_STATUS.PROCESSING
          ? 'מחלץ מתכון ברקע...'
          : job.status === IMPORT_JOB_STATUS.QUEUED
            ? 'ממתין לעיבוד ברקע...'
            : job.errorMessage || 'הייבוא נכשל — אפשר לנסות שוב או להזין ידנית.';

      const card = document.createElement('article');
      card.className = `mr-import-card${isReady ? ' mr-import-card--ready' : ''}${isFailed ? ' mr-import-card--failed' : ''}`;
      card.dataset.jobId = job.id;

      const top = document.createElement('div');
      top.className = 'mr-import-card__top';

      const iconWrap = document.createElement('div');
      iconWrap.className = 'mr-import-card__icon';
      iconWrap.setAttribute('aria-hidden', 'true');
      iconWrap.innerHTML = isWorking
        ? '<span class="mr-import-spinner"></span>'
        : isReady
          ? '✓'
          : '!';

      const textCol = document.createElement('div');
      textCol.className = 'mr-import-card__text';
      const titleEl = document.createElement('div');
      titleEl.className = 'mr-import-card__title';
      titleEl.textContent = title;
      const subEl = document.createElement('div');
      subEl.className = 'mr-import-card__subtitle';
      subEl.textContent = subtitle;
      textCol.append(titleEl, subEl);

      top.append(iconWrap, textCol);

      if (!isReady) {
        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'mr-import-card__close';
        closeBtn.setAttribute('aria-label', 'הסר מהרשימה');
        closeBtn.textContent = '✕';
        closeBtn.addEventListener('click', () => this.dismissImportJob(uid, job, false));
        top.append(closeBtn);
      }

      card.append(top);

      if (isReady) {
        const actions = document.createElement('div');
        actions.className = 'mr-import-card__actions';

        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'btn btn-ghost btn-sm';
        removeBtn.textContent = 'הסר';
        removeBtn.addEventListener('click', () => this.dismissImportJob(uid, job, true));

        const reviewBtn = document.createElement('a');
        reviewBtn.className = 'btn btn-primary btn-sm';
        reviewBtn.href = `/propose-recipe?importJobId=${encodeURIComponent(job.id)}`;
        reviewBtn.textContent = 'סקירה ושמירה';

        actions.append(removeBtn, reviewBtn);
        card.append(actions);
      } else if (isFailed) {
        const actions = document.createElement('div');
        actions.className = 'mr-import-card__actions';

        const manualBtn = document.createElement('a');
        manualBtn.className = 'btn btn-secondary btn-sm';
        manualBtn.href = `/propose-recipe?importJobId=${encodeURIComponent(job.id)}&manual=1`;
        manualBtn.textContent = 'הזן ידנית';

        const retryBtn = document.createElement('button');
        retryBtn.type = 'button';
        retryBtn.className = 'btn btn-primary btn-sm';
        retryBtn.textContent = 'נסה שוב';
        retryBtn.addEventListener('click', async () => {
          retryBtn.disabled = true;
          try {
            await ImportJobsService.retryJob(uid, job.id);
            showToast('הייבוא נשלח שוב לעיבוד ברקע', 'info');
          } catch {
            retryBtn.disabled = false;
            showToast('לא הצלחנו לנסות שוב כרגע.', 'error');
          }
        });

        actions.append(manualBtn, retryBtn);
        card.append(actions);
      }

      listEl.append(card);
    }
  },

  async dismissImportJob(uid, job, confirmFirst) {
    const runDelete = async () => {
      try {
        await ImportJobsService.deleteJob(uid, job.id);
        showToast('הייבוא הוסר', 'info');
      } catch {
        showToast('לא ניתן להסיר כרגע. נסו שוב.', 'error');
      }
    };

    if (!confirmFirst) {
      await runDelete();
      return;
    }

    const modal = this.container?.querySelector('#mr-discard-import-modal');
    if (!modal || typeof modal.confirm !== 'function') {
      await runDelete();
      return;
    }

    const name = job.extractedData?.name || job.sourceDomain || 'המתכון המיובא';
    modal.confirm(`להסיר את "${name}" מרשימת הייבוא?`, 'הסרת מתכון מיובא', 'הסר', 'ביטול');
    modal.addEventListener('confirm-approved', () => void runDelete(), { once: true });
  },

  async setupPushOptInBanner(user) {
    const banner = this.container?.querySelector('#mr-push-banner');
    const enableBtn = this.container?.querySelector('#mr-push-enable-btn');
    const dismissBtn = this.container?.querySelector('#mr-push-dismiss-btn');
    if (!banner || !enableBtn || !dismissBtn || !user) return;
    if (sessionStorage.getItem('cookbook_mr_push_dismissed') === '1') return;

    try {
      await notificationService.init();
      const status = await notificationService.getStatus();
      if (status !== 'default' && status !== 'granted-unregistered') return;

      banner.hidden = false;

      enableBtn.addEventListener('click', async () => {
        enableBtn.disabled = true;
        const prev = enableBtn.textContent;
        enableBtn.textContent = 'מפעיל...';
        const result = await notificationService.requestPermissionAndRegister(user.uid);
        if (result.ok) {
          banner.hidden = true;
          showToast('התראות הופעלו במכשיר זה', 'success');
        } else {
          enableBtn.disabled = false;
          enableBtn.textContent = prev;
          if (result.reason === 'denied') {
            banner.hidden = true;
            showToast('הדפדפן חסם את ההתראות. ניתן לאפשר אותן בהגדרות הדפדפן.', 'error');
          } else {
            showToast('הרשאת ההתראות לא אושרה.', 'info');
          }
        }
      });

      dismissBtn.addEventListener('click', () => {
        sessionStorage.setItem('cookbook_mr_push_dismissed', '1');
        banner.hidden = true;
      });
    } catch {
      // Non-fatal: notifications unsupported in this browser context
    }
  },

  /**
   * My recipes (with their badges) and the recipes I saved, loaded once for all
   * chips (the counts need every view); the current view and category apply here.
   */
  async loadRecipes({ category }) {
    const uid = authService.getCurrentUser()?.uid;
    const [mine, saved, shared] = await Promise.all([
      this.hasOwnRecipes ? RecipeSubmissionService.listMineWithStatus(uid) : [],
      this.loadSaved(),
      this.hasOwnRecipes ? this.loadShared(uid) : [],
    ]);
    const views = buildLibraryViews(mine, saved, shared);

    this.counts = Object.fromEntries(Object.entries(views).map(([v, list]) => [v, list.length]));
    this.renderCounts();

    const inView = views[this.view];
    this.viewTotal = inView.length;
    return category && category !== 'all' ? inView.filter((r) => r.category === category) : inView;
  },

  /** Recipes family shared with me; the rest of the library still loads if this fails. */
  async loadShared(uid) {
    try {
      return await RecipeShareService.listSharedWithMe(uid);
    } catch (error) {
      console.error('Error loading recipes shared with me:', error);
      return [];
    }
  },

  /** Saved recipes, one by one — a removed or now-private recipe is skipped. */
  async loadSaved() {
    const ids = await favoritesService.getUserFavorites();
    const recipes = await Promise.all(ids.map((id) => RecipeService.get(id).catch(() => null)));
    return recipes.filter(Boolean);
  },

  renderStaticParts() {
    const $ = (sel) => this.container.querySelector(sel);
    const newLabel = `${icons.plus}<span>מתכון חדש</span>`;
    $('#mr-new').innerHTML = newLabel;
    $('#mr-empty-new').innerHTML = newLabel;
    // Plain users have no recipes of their own: just what they saved.
    $('#mr-chips').hidden = !this.hasOwnRecipes;
    $('#mr-new').hidden = !this.hasOwnRecipes;
  },

  /**
   * On a phone the chips scroll sideways; fade whichever edge has more chips
   * beyond it, so it's always clear there's more to see.
   */
  setupChipFades() {
    const row = this.container.querySelector('#mr-chips');
    if (!row) return;
    const fades = attachScrollFades(row);
    this.updateChipFades = fades.update;
    this.chipFadesCleanup = fades.detach;
  },

  renderCounts() {
    Object.entries(this.counts).forEach(([view, count]) => {
      const el = this.container?.querySelector(`[data-count="${view}"]`);
      if (el) el.textContent = String(count);
    });
    // "Shared with me" appears once something is shared (or when it's the open view).
    const sharedChip = this.container?.querySelector('#mr-chip-shared');
    if (sharedChip) {
      sharedChip.hidden = !this.counts[LIBRARY_VIEW.SHARED] && this.view !== LIBRARY_VIEW.SHARED;
    }
    this.updateChipFades?.(); // counts change the chips' width
  },

  applyView() {
    const config = VIEWS[this.view];
    const $ = (sel) => this.container.querySelector(sel);

    this.container.querySelectorAll('.mr-chip').forEach((chip) => {
      if (chip.dataset.view === this.view) chip.setAttribute('aria-current', 'page');
      else chip.removeAttribute('aria-current');
    });
    $('#mr-lede').textContent = config.lede;
    $('#mr-empty-title').textContent = config.emptyTitle;
    $('#mr-empty-text').textContent = config.emptyText;
    const toBook = config.toBook || !this.hasOwnRecipes;
    $('#mr-empty-new').hidden = toBook;
    $('#mr-empty-book').hidden = !toBook;

    // "Mark tested" only in the To try view, where every card has it (so the
    // cards keep one height); elsewhere the recipe page menu offers it.
    $('#recipe-presentation-grid').toggleAttribute(
      'show-mark-tested',
      this.hasOwnRecipes && this.view === LIBRARY_VIEW.TO_TRY,
    );
  },

  /** "Mark tested" on a card: the same service call as the recipe page menu. */
  async markTested(recipeId) {
    if (!recipeId) return;
    try {
      await RecipeService.markTested(recipeId);
      showToast('סומן כנבדק', 'success');
      await this.list?.reloadAndDisplay();
    } catch (error) {
      console.error('Error marking recipe tested:', error);
      showToast('לא הצלחנו לסמן את המתכון כנבדק. נסו שוב.', 'error');
    }
  },

  /** The empty state replaces the list only when the view has no recipes at all. */
  updateEmptyState() {
    const empty = this.viewTotal === 0;
    const list = this.container?.querySelector('#mr-list');
    const emptyWrap = this.container?.querySelector('#mr-empty-wrap');
    if (list) list.hidden = empty;
    if (emptyWrap) emptyWrap.hidden = !empty;
  },

  updateURL({ currentCategory, currentSearchQuery, activeFilters }) {
    const router = window.spa?.router;
    if (!router) return;
    const params = router.buildCategoriesParams(currentCategory, currentSearchQuery, activeFilters);
    if (this.view !== LIBRARY_VIEW.ALL) params.view = this.view;
    router.updateParams(params);
  },

  redirectToHome() {
    if (window.spa?.router) window.spa.router.navigate('/home');
    else window.location.href = '/';
  },
};
