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
import toTryService from '../../js/services/users/to-try-service.js';
import { AppConfig } from '../../js/config/app-config.js';
import { icons } from '../../js/icons.js';
import {
  buildLibraryViews,
  filterLibraryBySource,
  LIBRARY_SORT,
  LIBRARY_SOURCE,
  LIBRARY_VIEW,
  mapLegacyLibraryView,
  sortLibraryRecipes,
} from '../../js/utils/recipes/library-views.js';
import { RecipeListController } from '../../lib/collections/recipe-list/recipe-list-controller.js';
import { showToast } from '../../lib/notifications/toast-notification/toast-notification.js';
import '../../styles/pages/categories-spa.css';
import '../../styles/pages/my-recipes-spa.css';

const TAB_COPY = {
  all: {
    lede: 'המתכונים שכתבתם, ששמרתם וששותפו איתכם במקום אחד.',
    emptyTitle: 'הספרייה עדיין ריקה',
    emptyText: 'כתבו מתכון משלכם, או שמרו מתכון מהספר המשפחתי בלחיצה על הלב.',
  },
  'to-try': {
    lede: 'מתכונים שסימנתם לנסות, מהספרייה שלכם או מהספר המשפחתי.',
    emptyTitle: 'אין כרגע מתכונים לנסות',
    emptyText: 'הוסיפו מתכון חדש או סמנו מתכון מהספר המשפחתי דרך תפריט הפעולות כדי שיופיע כאן.',
    toBook: true,
  },
};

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
    const mapped = mapLegacyLibraryView(params?.view);
    this.tab = mapped.tab;
    this.source = this.hasOwnRecipes ? mapped.source : LIBRARY_SOURCE.ALL;
    this.sort = LIBRARY_SORT.NEWEST;
    this.onlyDrafts = this.hasOwnRecipes && mapped.onlyDrafts;
    this.counts = {};
    this.drafts = [];
    this.ownToTryIds = new Set();
    this.userToTryIds = new Set();
    this.scrollYByTab = { all: 0, 'to-try': 0 };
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
    this.bindControls();
    this.applyView();

    this.onMarkTested = (event) => this.markTested(event.detail.recipeId);
    container
      .querySelector('#recipe-presentation-grid')
      ?.addEventListener('recipe-mark-tested', this.onMarkTested);

    // Saving, un-saving, or toggling to-try changes what the library holds.
    this.onLibraryDataChanged = () => this.list?.reloadAndDisplay();
    document.addEventListener('recipe-favorite-changed', this.onLibraryDataChanged);
    document.addEventListener('recipe-to-try-changed', this.onLibraryDataChanged);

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
    if (this.onLibraryDataChanged) {
      document.removeEventListener('recipe-favorite-changed', this.onLibraryDataChanged);
      document.removeEventListener('recipe-to-try-changed', this.onLibraryDataChanged);
      this.onLibraryDataChanged = null;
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
      description: 'הספרייה שלי: המתכונים שלי והמתכונים ששמרתי',
      keywords: 'מתכונים, ספרייה',
    };
  },

  async handleRouteChange(params) {
    if (!this.list) return;
    const mapped = mapLegacyLibraryView(params?.view);
    const nextTab = mapped.tab;
    const nextSource = this.hasOwnRecipes ? mapped.source : LIBRARY_SOURCE.ALL;
    const nextOnlyDrafts = this.hasOwnRecipes && mapped.onlyDrafts;

    if (nextTab === this.tab && nextSource === this.source && nextOnlyDrafts === this.onlyDrafts) {
      await this.list.applyState({
        category: params?.category || 'all',
        searchQuery: params?.q || '',
        favoritesOnly: params?.favorites === 'true',
      });
      return;
    }

    if (nextTab !== this.tab && !this.onlyDrafts) {
      this.scrollYByTab[this.tab] = window.scrollY || 0;
    }

    this.tab = nextTab;
    this.source = nextSource;
    this.onlyDrafts = nextOnlyDrafts;
    this.list.currentCategory = params?.category || 'all';
    this.list.currentSearchQuery = params?.q || '';
    this.list.filter?.setSearchQuery(this.list.currentSearchQuery);
    this.applyView();
    await this.list.reloadAndDisplay();
    const targetY = this.onlyDrafts ? 0 : this.scrollYByTab[this.tab] || 0;
    window.scrollTo({ top: targetY, behavior: 'instant' });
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

  async loadRecipes({ category }) {
    const uid = authService.getCurrentUser()?.uid;
    const [mine, favAndToTry, shared] = await Promise.all([
      this.hasOwnRecipes ? RecipeSubmissionService.listMineWithStatus(uid) : [],
      this.loadSavedAndToTry(),
      this.hasOwnRecipes ? this.loadShared(uid) : [],
    ]);
    const views = buildLibraryViews(mine, favAndToTry.saved, shared, favAndToTry.toTry);

    this.savedIds = favAndToTry.savedIds;
    this.userToTryIds = favAndToTry.toTryIds;
    this.ownToTryIds = new Set(mine.filter((r) => r.stage === 'to-try').map((r) => r.id));
    this.drafts = views[LIBRARY_VIEW.DRAFTS] || [];
    if (this.onlyDrafts && this.drafts.length === 0) {
      this.onlyDrafts = false;
    }

    this.counts = Object.fromEntries(Object.entries(views).map(([v, list]) => [v, list.length]));
    this.renderCounts();
    this.renderDraftsStrip();

    let inView = this.onlyDrafts
      ? this.drafts
      : this.tab === LIBRARY_VIEW.TO_TRY
        ? views[LIBRARY_VIEW.TO_TRY]
        : views[LIBRARY_VIEW.ALL];

    this.viewTotal = inView.length;

    if (!this.onlyDrafts) {
      if (this.hasOwnRecipes) {
        inView = filterLibraryBySource(inView, this.source, { savedIds: this.savedIds });
      }
      if (category && category !== 'all') {
        inView = inView.filter((r) => r.category === category);
      }
      inView = sortLibraryRecipes(inView, this.sort);
    }
    return inView;
  },

  async loadShared(uid) {
    try {
      return await RecipeShareService.listSharedWithMe(uid);
    } catch (error) {
      console.error('Error loading recipes shared with me:', error);
      return [];
    }
  },

  async loadSavedAndToTry() {
    const [favIds, toTryIds] = await Promise.all([
      favoritesService.getUserFavorites().catch(() => []),
      toTryService.getUserToTryIds().catch(() => []),
    ]);
    const uniqueIds = Array.from(new Set([...favIds, ...toTryIds]));
    const fetched = await Promise.all(
      uniqueIds.map(async (id) => [id, await RecipeService.get(id).catch(() => null)]),
    );
    const byId = new Map(fetched.filter(([, doc]) => Boolean(doc)));
    return {
      savedIds: new Set(favIds),
      toTryIds: new Set(toTryIds),
      saved: favIds.map((id) => byId.get(id)).filter(Boolean),
      toTry: toTryIds.map((id) => byId.get(id)).filter(Boolean),
    };
  },

  renderStaticParts() {
    const $ = (sel) => this.container.querySelector(sel);
    const newLabel = `${icons.plus}<span>מתכון חדש</span>`;
    $('#mr-new').innerHTML = newLabel;
    $('#mr-empty-new').innerHTML = newLabel;
    $('#mr-new').hidden = !this.hasOwnRecipes;
    const unifiedFilter = $('#unified-filter');
    if (unifiedFilter) {
      unifiedFilter.setAttribute('source-filter', this.hasOwnRecipes ? 'true' : 'false');
    }
  },

  bindControls() {
    const $ = (sel) => this.container.querySelector(sel);
    const draftsStrip = $('#mr-drafts-strip');
    const toggleDrafts = () => {
      this.onlyDrafts = !this.onlyDrafts;
      this.applyView();
      this.list?.reloadAndDisplay();
    };
    draftsStrip?.addEventListener('click', toggleDrafts);
    draftsStrip?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggleDrafts();
      }
    });
  },

  renderCounts() {
    Object.entries(this.counts).forEach(([view, count]) => {
      const el = this.container?.querySelector(`[data-count="${view}"]`);
      if (el) el.textContent = String(count);
    });
  },

  renderDraftsStrip() {
    const $ = (sel) => this.container?.querySelector(sel);
    const strip = $('#mr-drafts-strip');
    if (!strip) return;
    const count = this.drafts?.length || 0;
    const shouldShow = this.hasOwnRecipes && count > 0 && this.tab === 'all';
    strip.hidden = !shouldShow;
    if (!shouldShow) return;

    const titleEl = $('#mr-drafts-title');
    const subEl = $('#mr-drafts-sub');
    const pillEl = $('#mr-drafts-pill');
    if (this.onlyDrafts) {
      titleEl.textContent = `מציג טיוטות (${count})`;
      subEl.textContent = 'לחצו על מתכון לתצוגה או עריכה';
      pillEl.textContent = 'חזרה להכל ✕';
    } else {
      titleEl.textContent = count === 1 ? 'טיוטה אחת בהכנה' : `${count} טיוטות בהכנה`;
      subEl.textContent = this.drafts.map((d) => d.name).join(', ');
      pillEl.textContent = `הצג (${count})`;
    }
  },

  applyView() {
    const config = TAB_COPY[this.tab] || TAB_COPY.all;
    const $ = (sel) => this.container.querySelector(sel);

    this.container.querySelectorAll('.mr-seg-tab').forEach((tabEl) => {
      const active = tabEl.dataset.view === this.tab;
      if (active) tabEl.setAttribute('aria-current', 'page');
      else tabEl.removeAttribute('aria-current');
      tabEl.setAttribute('aria-selected', String(active));
    });

    const filterEl = $('#unified-filter');
    if (filterEl) filterEl.hidden = this.onlyDrafts;

    $('#mr-lede').textContent = config.lede;
    $('#mr-empty-title').textContent = config.emptyTitle;
    $('#mr-empty-text').textContent = config.emptyText;
    const toBook = Boolean(config.toBook || !this.hasOwnRecipes);
    $('#mr-empty-new').hidden = toBook;
    $('#mr-empty-book').hidden = !toBook;

    const grid = $('#recipe-presentation-grid');
    if (grid) {
      const isToTryView = !this.onlyDrafts && this.tab === LIBRARY_VIEW.TO_TRY;
      grid.toggleAttribute('show-mark-tested', isToTryView);
      grid.setAttribute('hide-statuses', isToTryView ? 'published to-try' : 'published');
    }
    this.renderDraftsStrip();
  },

  async markTested(recipeId) {
    if (!recipeId) return;
    try {
      const isOwnToTry = this.ownToTryIds?.has(recipeId);
      const isUserToTry = this.userToTryIds?.has(recipeId);
      const ops = [];
      if (isOwnToTry) ops.push(RecipeService.markTested(recipeId));
      if (isUserToTry) ops.push(toTryService.removeFromToTry(recipeId));
      await Promise.all(ops);
      showToast(isOwnToTry ? 'סומן כנבדק' : 'הוסר מרשימת ״לנסות״', 'success');
      await this.list?.reloadAndDisplay();
    } catch (error) {
      console.error('Error marking recipe tested:', error);
      showToast('לא הצלחנו לעדכן את המתכון. נסו שוב.', 'error');
    }
  },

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
    if (this.onlyDrafts) params.view = LIBRARY_VIEW.DRAFTS;
    else if (this.tab !== LIBRARY_VIEW.ALL) params.view = this.tab;
    else if (this.source !== LIBRARY_SOURCE.ALL) params.view = this.source;
    router.updateParams(params);
  },

  redirectToHome() {
    if (window.spa?.router) window.spa.router.navigate('/home');
    else window.location.href = '/';
  },
};
