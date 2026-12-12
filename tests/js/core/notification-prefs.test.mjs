import {
  DEFAULT_NOTIFICATION_PREFS,
  NOTIFICATION_CATEGORY,
  getVisibleNotificationCategories,
  isNotificationCategoryEnabled,
  normalizeNotificationPrefs,
} from '@cookbook/core/notification-prefs';

describe('@cookbook/core/notification-prefs', () => {
  test('defaults match spec (newRecipes off by default, others on)', () => {
    expect(DEFAULT_NOTIFICATION_PREFS).toEqual({
      imports: true,
      sharing: true,
      reviews: true,
      announcements: true,
      newRecipes: false,
      manager: true,
    });
  });

  test('isNotificationCategoryEnabled respects explicit booleans and falls back to defaults', () => {
    expect(isNotificationCategoryEnabled(null, NOTIFICATION_CATEGORY.IMPORTS)).toBe(true);
    expect(isNotificationCategoryEnabled(null, NOTIFICATION_CATEGORY.NEW_RECIPES)).toBe(false);
    expect(
      isNotificationCategoryEnabled({ newRecipes: true }, NOTIFICATION_CATEGORY.NEW_RECIPES),
    ).toBe(true);
    expect(isNotificationCategoryEnabled({ imports: false }, NOTIFICATION_CATEGORY.IMPORTS)).toBe(
      false,
    );
    expect(isNotificationCategoryEnabled({}, 'unknownCategory')).toBe(true);
  });

  test('normalizeNotificationPrefs merges valid booleans and strips unknown keys', () => {
    expect(
      normalizeNotificationPrefs({
        newRecipes: true,
        announcements: false,
        imports: 'yes',
        injected: true,
      }),
    ).toEqual({
      imports: true,
      sharing: true,
      reviews: true,
      announcements: false,
      newRecipes: true,
      manager: true,
    });
  });

  test('getVisibleNotificationCategories filters categories by role', () => {
    const userKeys = getVisibleNotificationCategories('user').map((c) => c.key);
    const approvedKeys = getVisibleNotificationCategories('approved').map((c) => c.key);
    const managerKeys = getVisibleNotificationCategories('manager').map((c) => c.key);

    expect(userKeys).toEqual(['reviews', 'newRecipes', 'announcements']);
    expect(approvedKeys).toEqual(['imports', 'sharing', 'reviews', 'newRecipes', 'announcements']);
    expect(managerKeys).toEqual([
      'imports',
      'sharing',
      'reviews',
      'newRecipes',
      'announcements',
      'manager',
    ]);
  });
});
