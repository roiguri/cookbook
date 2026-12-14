/**
 * Shared Cookbook Tips & "What's New" release registry (#450).
 *
 * Single source of truth for both versioned release highlights (shown once
 * after an app update) and evergreen feature guides (always browsable in
 * the "טיפים ומדריכים" hub). Consumed by Mobile today and ready for Web (#477).
 *
 * To announce features in a future release (e.g. 0.9.1), simply prepend new
 * entries with `version: '0.9.1'` to `COOKBOOK_TIPS` without touching UI code.
 */

/**
 * @typedef {'web' | 'mobile' | 'android' | 'ios'} TipPlatform
 * @typedef {'primary' | 'secondary' | 'caution' | 'neutral'} TipTone
 * @typedef {{ type: 'route', route: string, label: string } | { type: 'pin-widget', label: string }} TipAction
 * @typedef {{
 *   id: string,
 *   version: string | null,
 *   icon: string,
 *   tone: TipTone,
 *   title: string,
 *   summary: string,
 *   steps: string[],
 *   platforms: TipPlatform[],
 *   action?: TipAction,
 * }} CookbookTip
 */

/** @type {ReadonlyArray<CookbookTip>} */
export const COOKBOOK_TIPS = Object.freeze([
  // --- New in v0.9.0 ---
  {
    id: 'cook-mode',
    version: '0.9.0',
    icon: 'flame-outline',
    tone: 'caution',
    title: 'מצב בישול נוח במטבח',
    summary: 'מסך נקי שמשאיר את התצוגה דלוקה בזמן ההכנה ומאפשר לסמן שלבים.',
    steps: [
      'פתחו כל מתכון ולחצו על כפתור "מצב בישול" בחלק העליון של המתכון.',
      'המסך יישאר דלוק אוטומטית כדי שלא תצטרכו לגעת בטלפון עם ידיים מלוכלכות.',
      'סמנו מצרכים ושלבי הכנה תוך כדי עבודה, וצאו ממצב הבישול בלחיצה אחת בסיום.',
    ],
    platforms: ['mobile'],
    action: { type: 'route', route: '/categories', label: 'לבחירת מתכון לבישול' },
  },
  {
    id: 'android-widgets',
    version: '0.9.0',
    icon: 'grid-outline',
    tone: 'primary',
    title: 'וידג׳טים למסך הבית',
    summary: 'גישה מהירה למתכונים, לארוחה שלי ולחיפוש ישירות ממסך הבית של הטלפון.',
    steps: [
      'בחרו בין וידג׳ט קיצורי דרך (כולל כפתור בית, חיפוש וייבוא מהיר) לבין וידג׳ט "הארוחה שלי".',
      'אפשר להוסיף וידג׳ט בלחיצה אחת מכאן או בלחיצה ארוכה על מסך הבית של אנדרואיד.',
      'וידג׳ט "הארוחה שלי" מציג את המתכונים הפעילים ומתעדכן אוטומטית.',
    ],
    platforms: ['android'],
    action: { type: 'pin-widget', label: 'הוספת וידג׳ט למסך הבית' },
  },
  {
    id: 'share-background-import',
    version: '0.9.0',
    icon: 'sparkles-outline',
    tone: 'primary',
    title: 'שיתוף וייבוא חכם ברקע',
    summary: 'שתפו מתכון מאינסטגרם, יוטיוב, אתר או תמונה והמשיכו להשתמש באפליקציה בזמן הייבוא.',
    steps: [
      'בכל אפליקציה אחרת לחצו על "שתף" ובחרו ב-Cookbook, או היכנסו לייבוא מתכון באפליקציה.',
      'המתכון עובר עיבוד חכם ברקע ואפשר להמשיך לגלוש או לסגור את האפליקציה בינתיים.',
      'תקבלו התראה ברגע שהמתכון מוכן לשמירה ועריכה ב"הספרייה שלי".',
    ],
    platforms: ['mobile'],
    action: { type: 'route', route: '/propose-recipe', label: 'לייבוא מתכון חדש' },
  },

  // --- Evergreen features (always browsable in Tips hub) ---
  {
    id: 'my-meal',
    version: null,
    icon: 'restaurant-outline',
    tone: 'primary',
    title: 'הארוחה שלי ורשימת קניות משולבת',
    summary: 'אחדו כמה מתכונים לארוחה אחת וקבלו רשימת מצרכים מסודרת אחת.',
    steps: [
      'בתוך כל מתכון לחצו על "הוספה לארוחה שלי" כדי לצרף אותו לתפריט הפעיל.',
      'היכנסו למסך "הארוחה שלי" כדי לעבור בקלות בין המתכונים שבחרתם.',
      'פתחו את רשימת המצרכים המשולבת, סמנו מה שכבר יש בבית או שתפו אותה בווטסאפ.',
    ],
    platforms: ['web', 'mobile'],
    action: { type: 'route', route: '/my-meal', label: 'פתיחת הארוחה שלי' },
  },
  {
    id: 'private-recipes-sharing',
    version: null,
    icon: 'lock-closed-outline',
    tone: 'neutral',
    title: 'מתכונים פרטיים ושיתוף עם המשפחה',
    summary: 'שמרו מתכונים אישיים ב"הספרייה שלי" ושתפו אותם רק עם מי שתבחרו.',
    steps: [
      'הוסיפו מתכון חדש ובחרו לשמור אותו כמתכון פרטי ב"הספרייה שלי".',
      'מתוך תפריט הפעולות של מתכון פרטי תוכלו לשתף אותו עם בני משפחה ספציפיים.',
      'כשהמתכון מוכן לכולם, שלחו אותו לאישור כדי שיפורסם בספר המשפחתי.',
    ],
    platforms: ['web', 'mobile'],
    action: { type: 'route', route: '/my-recipes', label: 'מעבר להספרייה שלי' },
  },
  {
    id: 'suggest-edit',
    version: null,
    icon: 'create-outline',
    tone: 'secondary',
    title: 'הצעת עריכה למתכון משפחתי',
    summary: 'שדרגתם כמות או מצאתם טיפ חשוב? שלחו הצעת עריכה בקלות.',
    steps: [
      'פתחו כל מתכון מפורסם ולחצו על תפריט שלוש הנקודות בפינה העליונה.',
      'בחרו "הצע עריכה", כתבו את השינוי המוצע ושלחו לאישור מנהלי הספר.',
      'ברגע שההצעה תאושר, המתכון יתעדכן לכולם ותקבלו התראה.',
    ],
    platforms: ['web', 'mobile'],
    action: { type: 'route', route: '/categories', label: 'לעיון במתכונים' },
  },
  {
    id: 'custom-notifications',
    version: null,
    icon: 'notifications-outline',
    tone: 'caution',
    title: 'התראות מותאמות אישית',
    summary: 'בחרו בדיוק על מה לקבל התראה: מתכונים חדשים, תגובות, ייבוא או שיתופים.',
    steps: [
      'היכנסו ללשונית "עוד" וגללו אל אזור ההתראות.',
      'פתחו את הגדרות הקטגוריות והדליקו או כבו כל סוג התראה בנפרד.',
      'הבחירות נשמרות בחשבון שלכם ומסתנכרנות אוטומטית.',
    ],
    platforms: ['web', 'mobile'],
    action: { type: 'route', route: '/more', label: 'להגדרות ההתראות' },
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
 * Returns all tips (versioned + evergreen) applicable to `platform`.
 * @param {'android' | 'ios' | 'web'} platform
 * @param {ReadonlyArray<CookbookTip>} [catalog]
 * @returns {CookbookTip[]}
 */
export function getTipsForPlatform(platform, catalog = COOKBOOK_TIPS) {
  return catalog.filter((tip) => matchesTipPlatform(tip, platform));
}

/**
 * Returns all unseen "What's New" tips for an app upgrade (`lastSeenVersion` -> `currentVersion`),
 * sorted newest version first.
 *
 * Returns an empty array on fresh installs (`!lastSeenVersion`) or when no new versioned tips
 * exist between `(lastSeenVersion, currentVersion]`.
 *
 * @param {{
 *   lastSeenVersion: string | null | undefined,
 *   currentVersion: string | null | undefined,
 *   platform: 'android' | 'ios' | 'web',
 *   catalog?: ReadonlyArray<CookbookTip>,
 * }} params
 * @returns {CookbookTip[]}
 */
export function getUnseenWhatsNewTips({
  lastSeenVersion,
  currentVersion,
  platform,
  catalog = COOKBOOK_TIPS,
}) {
  if (!lastSeenVersion || !currentVersion) return [];
  if (!parseSemver(lastSeenVersion) || !parseSemver(currentVersion)) return [];
  if (compareSemver(currentVersion, lastSeenVersion) <= 0) return [];

  const matched = catalog.filter(
    (tip) =>
      typeof tip.version === 'string' &&
      matchesTipPlatform(tip, platform) &&
      compareSemver(tip.version, lastSeenVersion) > 0 &&
      compareSemver(tip.version, currentVersion) <= 0,
  );

  // Stable sort by newest version first
  return matched
    .map((tip, index) => ({ tip, index }))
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
