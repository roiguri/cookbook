/**
 * Shared Cookbook Tips & "What's New" release registry (#450).
 *
 * Single source of truth for both versioned release highlights (shown once
 * after an app update) and evergreen feature guides (always browsable in
 * the "טיפים ומדריכים" hub). Consumed by Mobile today and ready for Web (#477).
 *
 * Version numbers are strictly internal (used only to detect unseen updates)
 * and are never displayed in user-facing UI copy.
 */

/**
 * @typedef {'web' | 'mobile' | 'android' | 'ios'} TipPlatform
 * @typedef {'guest' | 'user' | 'approved' | 'manager'} TipUserRole
 * @typedef {'primary' | 'secondary' | 'caution' | 'neutral'} TipTone
 * @typedef {'cook-mode' | 'cook-timers' | 'widgets' | 'share-import' | 'clay-avatars' | 'my-meal' | 'private-recipes' | 'suggest-edit' | 'notifications' | 'onboarding'} TipPreviewType
 * @typedef {{ type: 'route', route: string, label: string } | { type: 'pin-widget', label: string } | { type: 'replay-onboarding', label: string }} TipAction
 * @typedef {{ teaser?: string, headline?: string, steps?: string[] }} TipRoleContentOverride
 * @typedef {{
 *   id: string,
 *   version: string | null,
 *   icon: string,
 *   tone: TipTone,
 *   preview: TipPreviewType,
 *   title: string,
 *   teaser: string,
 *   headline: string,
 *   steps: string[],
 *   platforms: TipPlatform[],
 *   roles?: TipUserRole[],
 *   approvedContent?: TipRoleContentOverride,
 *   action?: TipAction,
 * }} CookbookTip
 */

/** @type {ReadonlyArray<CookbookTip>} */
export const COOKBOOK_TIPS = Object.freeze([
  // --- New in 0.9.1 ---
  {
    id: 'cook-mode',
    version: '0.9.1',
    icon: 'flame-outline',
    tone: 'caution',
    preview: 'cook-mode',
    title: 'מצב בישול',
    teaser: 'מסך דלוק, שלבים ברורים ומצרכים נגישים בלחיצה',
    headline: 'מבשלים בנוחות עם המצרכים תמיד בהישג יד',
    steps: [
      'פותחים כל מתכון ולוחצים על "מצב בישול"',
      'המסך נשאר דלוק ומציג את שלבי ההכנה בצורה נקייה',
      'פותחים את רשימת המצרכים בכל רגע מבלי לצאת מהקונטקסט',
      'מסמנים מצרכים ושלבים שהושלמו תוך כדי בישול',
    ],
    platforms: ['mobile'],
    action: { type: 'route', route: '/categories', label: 'לבחירת מתכון' },
  },
  {
    id: 'cook-mode-timers',
    version: '0.9.1',
    icon: 'timer-outline',
    tone: 'primary',
    preview: 'cook-timers',
    title: 'טיימרים חכמים',
    teaser: 'הפעלת טיימר בלחיצה מכל שלב, גם ברקע ובמסך הנעול',
    headline: 'טיימרים מדויקים שנשארים איתכם לאורך כל הבישול',
    steps: [
      'במצב בישול, זמני ההכנה בכל שלב מופיעים ככפתור מוכן להפעלה בלחיצה',
      'אפשר להפעיל כמה טיימרים במקביל או לפתוח טיימר מהיר מכפתור השעון',
      'הטיימרים רצים ברקע ומופיעים בבועה צפה ובהתראות גם כשעוברים אפליקציה',
      'אפשר לבחור את צליל הטיימר האהוב עליכם מתוך צלילי המטבח',
    ],
    platforms: ['mobile'],
    action: { type: 'route', route: '/categories', label: 'לבחירת מתכון' },
  },
  {
    id: 'android-widgets',
    version: '0.9.1',
    icon: 'grid-outline',
    tone: 'primary',
    preview: 'widgets',
    title: 'וידג׳טים למסך הבית',
    teaser: 'קיצורי דרך, הצעת מתכון יומית וחיפוש מהיר ממסך הבית',
    headline: 'גישה מהירה למתכונים ולהצעות יומיות ישירות ממסך הבית',
    steps: [
      'בוחרים למעלה את הווידג׳ט שרוצים: קיצורי דרך, מה נבשל היום או חיפוש מהיר',
      'לוחצים "הוספה למסך הבית" או מוסיפים בלחיצה ארוכה על מסך הבית',
      'אפשר גם להצמיד מתכון אהוב ישירות ממסך המתכון עצמו',
    ],
    platforms: ['android'],
    action: { type: 'pin-widget', label: 'הוספה למסך הבית' },
  },
  {
    id: 'share-background-import',
    version: '0.9.1',
    icon: 'sparkles-outline',
    tone: 'primary',
    preview: 'share-import',
    title: 'ייבוא חכם מכל מקום',
    teaser: 'אינסטגרם, טיקטוק, יוטיוב, אתרים ותמונות ישר לטיוטות',
    headline: 'משתפים מתכון מכל אפליקציה והוא נשמר אוטומטית אצלכם',
    steps: [
      'ראיתם מתכון באינסטגרם, טיקטוק, יוטיוב, אתר או תמונה? לוחצים "שתף" ובוחרים את האפליקציה',
      'הייבוא רץ ברקע בזמן שממשיכים לגלול כרגיל',
      'המתכון נשמר אוטומטית כטיוטה פרטית ב"הספרייה שלי" תחת "לנסות" כולל תמונה וקרדיט',
      'מקבלים התראה ישר למתכון, מוכן לבישול, עריכה או פרסום למשפחה',
    ],
    platforms: ['mobile'],
    roles: ['approved', 'manager'],
    action: { type: 'route', route: '/propose-recipe?openImport=1', label: 'לייבוא מתכון' },
  },
  {
    id: 'clay-avatars',
    version: '0.9.1',
    icon: 'happy-outline',
    tone: 'secondary',
    preview: 'clay-avatars',
    title: 'אווטארים חדשים',
    teaser: '24 דמויות חדשות של בשלנים, אוכל וחיות מטבח',
    headline: 'בוחרים דמות חדשה לפרופיל בלחיצה אחת',
    steps: [
      'נכנסים לפרופיל ולוחצים על "שינוי אווטאר"',
      'בוחרים בלחיצה אחת מתוך 24 דמויות חדשות: בשלנים, אוכל עם אופי וחיות מטבח',
      'האווטאר מתעדכן מיד בפרופיל ובכל המתכונים שלכם',
    ],
    approvedContent: {
      teaser: '24 דמויות חדשות ואפשרות ליצור אווטאר אישי מתמונה',
      headline: 'בוחרים דמות חדשה או יוצרים אווטאר אישי מתמונה',
      steps: [
        'נכנסים לפרופיל ולוחצים על "שינוי אווטאר"',
        'בוחרים בלחיצה אחת מתוך 24 דמויות חדשות: בשלנים, אוכל עם אופי וחיות מטבח',
        'אפשר גם להעלות תמונה ולעצב אווטאר אישי עם כובע שף, בנדנה, סינר ואביזר ביד',
        'האווטאר האישי נשמר למעלה, כך שאפשר להחליף דמות ולחזור אליו בכל רגע',
      ],
    },
    platforms: ['mobile'],
    action: { type: 'route', route: '/auth', label: 'לבחירת אווטאר' },
  },

  // --- Evergreen features ---
  {
    id: 'my-meal',
    version: null,
    icon: 'restaurant-outline',
    tone: 'primary',
    preview: 'my-meal',
    title: 'הארוחה שלי',
    teaser: 'מתכננים ארוחה שלמה ורשימת קניות אחת',
    headline: 'מתכננים ארוחה שלמה עם רשימת קניות מאוחדת',
    steps: [
      'לוחצים "הוספה לארוחה שלי" בכל מתכון שרוצים להכין',
      'עוברים בקלות בין כל מתכוני הארוחה ממסך אחד',
      'מרכזים את כל המצרכים ברשימה אחת משולבת ואפילו משתפים אותה לקניות',
    ],
    platforms: ['web', 'mobile'],
    action: { type: 'route', route: '/my-meal', label: 'לארוחה שלי' },
  },
  {
    id: 'private-recipes-sharing',
    version: null,
    icon: 'lock-closed-outline',
    tone: 'neutral',
    preview: 'private-recipes',
    title: 'הספרייה שלי',
    teaser: 'מתכונים פרטיים ושיתוף עם מי שבוחרים',
    headline: 'שומרים מתכונים אישיים ומשתפים עם מי שבוחרים',
    steps: [
      'שומרים מתכון חדש כפרטי ב"הספרייה שלי"',
      'משתפים מתכון פרטי עם בני משפחה ספציפיים מתפריט הפעולות',
      'אם המתכון מוצלח, אפשר לשתף עם כל המשפחה!',
    ],
    platforms: ['web', 'mobile'],
    action: { type: 'route', route: '/my-recipes', label: 'לספרייה שלי' },
  },
  {
    id: 'suggest-edit',
    version: null,
    icon: 'create-outline',
    tone: 'secondary',
    preview: 'suggest-edit',
    title: 'הצעת עריכה',
    teaser: 'מציעים שיפורים למתכונים משפחתיים',
    headline: 'מצאתם שדרוג למתכון? מציעים עריכה בקלות',
    steps: [
      'פותחים מתכון משפחתי ולוחצים על תפריט שלוש הנקודות',
      'בוחרים "הצע עריכה" וכותבים את השינוי המוצע',
      'מקבלים התראה ברגע שההצעה מאושרת והמתכון מתעדכן',
    ],
    platforms: ['web', 'mobile'],
    action: { type: 'route', route: '/categories', label: 'לעיון במתכונים' },
  },
  {
    id: 'custom-notifications',
    version: null,
    icon: 'notifications-outline',
    tone: 'caution',
    preview: 'notifications',
    title: 'התראות חכמות',
    teaser: 'בוחרים בדיוק על מה לקבל עדכון',
    headline: 'בוחרים בדיוק על מה לקבל עדכון',
    steps: [
      'נכנסים ללשונית "עוד" ואל אזור ההתראות',
      'מדליקים או מכבים כל קטגוריה בנפרד (מתכונים, תגובות, ייבוא)',
      'ההעדפות נשמרות בחשבון ומסתנכרנות אוטומטית',
    ],
    platforms: ['web', 'mobile'],
    action: { type: 'route', route: '/more', label: 'להגדרות התראות' },
  },
  {
    id: 'onboarding',
    version: null,
    icon: 'compass-outline',
    tone: 'neutral',
    preview: 'onboarding',
    title: 'סיור היכרות',
    teaser: 'צפייה מחדש במסכי הפתיחה של האפליקציה',
    headline: 'סיור קצר להיכרות עם ספר המתכונים',
    steps: [
      'צפו מחדש במסכי הפתיחה וההיכרות של האפליקציה',
      'הגדירו בקלות הרשאות התראות או הוסיפו וידג׳טים למסך הבית',
    ],
    platforms: ['mobile'],
    action: { type: 'replay-onboarding', label: 'הפעלת סיור היכרות' },
  },
]);

/**
 * Parses a SemVer string like "0.9.1" or "v1.2.3-beta.1" into [major, minor, patch].
 * @param {string | null | undefined} raw
 * @returns {[number, number, number] | null}
 */
export function parseSemver(raw) {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/^v/i, '').split('-')[0];
  const parts = cleaned.split('.');
  if (parts.length < 2 || parts.length > 3) return null;
  const nums = [Number(parts[0]), Number(parts[1]), Number(parts[2] ?? 0)];
  if (nums.some((n) => !Number.isInteger(n) || n < 0)) return null;
  return /** @type {[number, number, number]} */ (nums);
}

/**
 * Compares two SemVer strings. Returns -1 if a < b, 0 if equal, 1 if a > b.
 * @param {string} a
 * @param {string} b
 * @returns {-1 | 0 | 1}
 */
export function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa && !pb) return 0;
  if (!pa) return -1;
  if (!pb) return 1;
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1;
  }
  return 0;
}

/**
 * Checks whether a tip applies to the given runtime platform ('android' | 'ios' | 'web').
 * @param {CookbookTip} tip
 * @param {'android' | 'ios' | 'web'} platform
 * @returns {boolean}
 */
export function matchesTipPlatform(tip, platform) {
  if (!tip || !Array.isArray(tip.platforms)) return false;
  if (tip.platforms.includes(platform)) return true;
  if ((platform === 'android' || platform === 'ios') && tip.platforms.includes('mobile')) {
    return true;
  }
  return false;
}

/**
 * Returns true when `role` has approved family/manager privileges.
 * @param {TipUserRole | null | undefined} role
 * @returns {boolean}
 */
export function isApprovedTipRole(role) {
  return role === 'approved' || role === 'manager';
}

/**
 * Checks whether a tip is visible for the given user role.
 * When `role` is omitted (`undefined`), all tips match (unfiltered platform lookup).
 * @param {CookbookTip} tip
 * @param {TipUserRole | null | undefined} role
 * @returns {boolean}
 */
export function matchesTipRole(tip, role) {
  if (!tip) return false;
  if (!Array.isArray(tip.roles) || tip.roles.length === 0) return true;
  if (role === undefined) return true;
  if (!role) return false;
  return tip.roles.includes(role);
}

/**
 * Resolves role-specific copy overrides (e.g., `approvedContent`) on a tip.
 * @param {CookbookTip} tip
 * @param {TipUserRole | null | undefined} role
 * @returns {CookbookTip}
 */
export function resolveTipForRole(tip, role) {
  if (tip && tip.approvedContent && isApprovedTipRole(role)) {
    return {
      ...tip,
      ...tip.approvedContent,
    };
  }
  return tip;
}

/**
 * Returns all tips (versioned + evergreen) applicable to `platform` (and optional `role`).
 * Supports both legacy `(platform, catalog)` and options `(platform, { role, catalog })`.
 * @param {'android' | 'ios' | 'web'} platform
 * @param {ReadonlyArray<CookbookTip> | { role?: TipUserRole | null, catalog?: ReadonlyArray<CookbookTip> }} [catalogOrOptions]
 * @returns {CookbookTip[]}
 */
export function getTipsForPlatform(platform, catalogOrOptions = COOKBOOK_TIPS) {
  const isCatalogArray = Array.isArray(catalogOrOptions);
  const catalog = isCatalogArray ? catalogOrOptions : (catalogOrOptions?.catalog ?? COOKBOOK_TIPS);
  const role = isCatalogArray ? undefined : catalogOrOptions?.role;

  return catalog
    .filter((tip) => matchesTipPlatform(tip, platform) && matchesTipRole(tip, role))
    .map((tip) => resolveTipForRole(tip, role));
}

/**
 * Returns all unseen "What's New" tips for an app upgrade (`lastSeenVersion` -> `currentVersion`),
 * sorted newest version first.
 *
 * @param {{
 *   lastSeenVersion: string | null | undefined,
 *   currentVersion: string | null | undefined,
 *   platform: 'android' | 'ios' | 'web',
 *   role?: TipUserRole | null,
 *   catalog?: ReadonlyArray<CookbookTip>,
 * }} params
 * @returns {CookbookTip[]}
 */
export function getUnseenWhatsNewTips({
  lastSeenVersion,
  currentVersion,
  platform,
  role,
  catalog = COOKBOOK_TIPS,
}) {
  if (!lastSeenVersion || !currentVersion) return [];
  if (!parseSemver(lastSeenVersion) || !parseSemver(currentVersion)) return [];
  if (compareSemver(currentVersion, lastSeenVersion) <= 0) return [];

  const matched = catalog.filter(
    (tip) =>
      typeof tip.version === 'string' &&
      matchesTipPlatform(tip, platform) &&
      matchesTipRole(tip, role) &&
      compareSemver(tip.version, lastSeenVersion) > 0 &&
      compareSemver(tip.version, currentVersion) <= 0,
  );

  return matched
    .map((tip, index) => ({ tip: resolveTipForRole(tip, role), index }))
    .sort((a, b) => {
      const cmp = compareSemver(
        /** @type {string} */ (b.tip.version),
        /** @type {string} */ (a.tip.version),
      );
      return cmp !== 0 ? cmp : a.index - b.index;
    })
    .map((entry) => entry.tip);
}

/**
 * Groups platform-filtered tips into versioned releases (newest first) and evergreen tips.
 * @param {ReadonlyArray<CookbookTip>} tips
 * @returns {{ releases: Array<{ version: string, tips: CookbookTip[] }>, evergreen: CookbookTip[] }}
 */
export function groupTipsByVersion(tips) {
  const byVersion = new Map();
  const evergreen = [];

  for (const tip of tips) {
    if (tip.version) {
      if (!byVersion.has(tip.version)) byVersion.set(tip.version, []);
      byVersion.get(tip.version).push(tip);
    } else {
      evergreen.push(tip);
    }
  }

  const releases = [...byVersion.entries()]
    .sort(([va], [vb]) => compareSemver(vb, va))
    .map(([version, versionTips]) => ({ version, tips: versionTips }));

  return { releases, evergreen };
}
