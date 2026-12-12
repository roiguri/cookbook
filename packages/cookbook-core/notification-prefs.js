/**
 * Shared notification categories & preference defaults across Web, Mobile, and Cloud Functions.
 *
 * Stored on `users/{uid}.notificationPrefs` as a sparse boolean map; omitted keys
 * fall back to `DEFAULT_NOTIFICATION_PREFS` so existing users need zero migration.
 */

export const NOTIFICATION_CATEGORY = Object.freeze({
  IMPORTS: 'imports',
  SHARING: 'sharing',
  REVIEWS: 'reviews',
  ANNOUNCEMENTS: 'announcements',
  NEW_RECIPES: 'newRecipes',
  MANAGER: 'manager',
});

export const NOTIFICATION_CATEGORY_KEYS = Object.freeze(Object.values(NOTIFICATION_CATEGORY));

export const DEFAULT_NOTIFICATION_PREFS = Object.freeze({
  [NOTIFICATION_CATEGORY.IMPORTS]: true,
  [NOTIFICATION_CATEGORY.SHARING]: true,
  [NOTIFICATION_CATEGORY.REVIEWS]: true,
  [NOTIFICATION_CATEGORY.ANNOUNCEMENTS]: true,
  [NOTIFICATION_CATEGORY.NEW_RECIPES]: false, // opt-in (can be noisy)
  [NOTIFICATION_CATEGORY.MANAGER]: true,
});

export const NOTIFICATION_CATEGORY_META = Object.freeze([
  {
    key: NOTIFICATION_CATEGORY.IMPORTS,
    title: 'ייבוא מתכונים ברקע',
    subtitle: 'עדכון כשמתכון שייבאתם מקישור או מתמונה מוכן בספרייה',
    roles: ['approved', 'manager'],
  },
  {
    key: NOTIFICATION_CATEGORY.SHARING,
    title: 'מתכונים ששותפו איתי',
    subtitle: 'כשמישהו מהמשפחה משתף איתכם מתכון פרטי',
    roles: ['approved', 'manager'],
  },
  {
    key: NOTIFICATION_CATEGORY.REVIEWS,
    title: 'עדכונים על מתכונים ששלחתי',
    subtitle: 'כשמתכון או הצעת עריכה ששלחתם מאושרים או ממתינים לתיקון',
    roles: ['user', 'approved', 'manager'],
  },
  {
    key: NOTIFICATION_CATEGORY.NEW_RECIPES,
    title: 'מתכונים חדשים בספר המשפחתי',
    subtitle: 'התראה בכל פעם שמתפרסם מתכון חדש בספר',
    roles: ['user', 'approved', 'manager'],
  },
  {
    key: NOTIFICATION_CATEGORY.ANNOUNCEMENTS,
    title: 'עדכוני אפליקציה והודעות',
    subtitle: 'גרסאות חדשות, פיצ׳רים ועדכונים חשובים',
    roles: ['user', 'approved', 'manager'],
  },
  {
    key: NOTIFICATION_CATEGORY.MANAGER,
    title: 'התראות ניהול',
    subtitle: 'מתכונים והצעות עריכה שממתינים לאישור בממשק הניהול',
    roles: ['manager'],
  },
]);

export function isNotificationCategoryEnabled(prefs, category) {
  if (!category || !Object.prototype.hasOwnProperty.call(DEFAULT_NOTIFICATION_PREFS, category)) {
    return true;
  }
  if (prefs && typeof prefs === 'object' && typeof prefs[category] === 'boolean') {
    return prefs[category];
  }
  return DEFAULT_NOTIFICATION_PREFS[category];
}

export function normalizeNotificationPrefs(prefs) {
  const out = { ...DEFAULT_NOTIFICATION_PREFS };
  if (!prefs || typeof prefs !== 'object') return out;
  for (const key of NOTIFICATION_CATEGORY_KEYS) {
    if (typeof prefs[key] === 'boolean') {
      out[key] = prefs[key];
    }
  }
  return out;
}

export function getVisibleNotificationCategories(role = 'user') {
  return NOTIFICATION_CATEGORY_META.filter((item) => item.roles.includes(role));
}
