import {
  COOKBOOK_TIPS,
  compareSemver,
  getTipsForPlatform,
  getUnseenWhatsNewTips,
  groupTipsByVersion,
  matchesTipPlatform,
  parseSemver,
} from '../../../packages/cookbook-core/cookbook-tips.js';

describe('@cookbook/core cookbook-tips registry (#450)', () => {
  test('parseSemver and compareSemver handle standard and v-prefixed versions', () => {
    expect(parseSemver('0.9.0')).toEqual([0, 9, 0]);
    expect(parseSemver('v1.2.3-beta.1')).toEqual([1, 2, 3]);
    expect(parseSemver('invalid')).toBeNull();
    expect(compareSemver('0.9.1', '0.9.0')).toBe(1);
    expect(compareSemver('0.9.0', '0.10.0')).toBe(-1);
    expect(compareSemver('0.9.0', '0.9.0')).toBe(0);
  });

  test('filters Android-only widget tip out of iOS and Web', () => {
    const androidIds = getTipsForPlatform('android').map((t) => t.id);
    const iosIds = getTipsForPlatform('ios').map((t) => t.id);
    const webIds = getTipsForPlatform('web').map((t) => t.id);

    expect(androidIds).toContain('android-widgets');
    expect(androidIds).toContain('cook-mode');
    expect(androidIds).toContain('cook-mode-timers');
    expect(iosIds).not.toContain('android-widgets');
    expect(iosIds).toContain('cook-mode');
    expect(iosIds).toContain('cook-mode-timers');
    expect(webIds).not.toContain('android-widgets');
    expect(webIds).not.toContain('cook-mode-timers');
    expect(webIds).toContain('my-meal');
    expect(matchesTipPlatform(COOKBOOK_TIPS[0], 'ios')).toBe(true);
  });

  test('getUnseenWhatsNewTips returns empty on fresh install or same/older version', () => {
    expect(
      getUnseenWhatsNewTips({
        lastSeenVersion: null,
        currentVersion: '0.9.0',
        platform: 'android',
      }),
    ).toEqual([]);
    expect(
      getUnseenWhatsNewTips({
        lastSeenVersion: '0.9.0',
        currentVersion: '0.9.0',
        platform: 'android',
      }),
    ).toEqual([]);
    expect(
      getUnseenWhatsNewTips({
        lastSeenVersion: '0.9.1',
        currentVersion: '0.9.0',
        platform: 'android',
      }),
    ).toEqual([]);
  });

  test('getUnseenWhatsNewTips returns all unseen features across skipped versions, sorted newest first', () => {
    const catalog = [
      { id: 'v90', version: '0.9.0', platforms: ['mobile'] },
      { id: 'v91', version: '0.9.1', platforms: ['mobile'] },
      { id: 'v92-a', version: '0.9.2', platforms: ['mobile'] },
      { id: 'v92-b', version: '0.9.2', platforms: ['android'] },
      { id: 'evergreen', version: null, platforms: ['mobile'] },
    ];

    const androidJump = getUnseenWhatsNewTips({
      lastSeenVersion: '0.9.0',
      currentVersion: '0.9.2',
      platform: 'android',
      catalog,
    });
    expect(androidJump.map((t) => t.id)).toEqual(['v92-a', 'v92-b', 'v91']);

    const iosJump = getUnseenWhatsNewTips({
      lastSeenVersion: '0.9.0',
      currentVersion: '0.9.2',
      platform: 'ios',
      catalog,
    });
    expect(iosJump.map((t) => t.id)).toEqual(['v92-a', 'v91']);
  });

  test('groupTipsByVersion separates newest-first releases from evergreen tips', () => {
    const { releases, evergreen } = groupTipsByVersion(getTipsForPlatform('android'));
    expect(releases).toHaveLength(1);
    expect(releases[0].version).toBe('0.9.1');
    expect(releases[0].tips.map((t) => t.id)).toEqual([
      'cook-mode',
      'cook-mode-timers',
      'android-widgets',
      'share-background-import',
      'clay-avatars',
    ]);
    expect(evergreen.length).toBeGreaterThanOrEqual(4);
  });

  test('filters approved-only tips and resolves role-specific copy for regular vs approved users', () => {
    const guestTips = getTipsForPlatform('android', { role: 'guest' });
    const regularTips = getTipsForPlatform('android', { role: 'user' });
    const approvedTips = getTipsForPlatform('android', { role: 'approved' });
    const managerTips = getTipsForPlatform('android', { role: 'manager' });

    expect(guestTips.map((t) => t.id)).not.toContain('share-background-import');
    expect(regularTips.map((t) => t.id)).not.toContain('share-background-import');
    expect(approvedTips.map((t) => t.id)).toContain('share-background-import');
    expect(managerTips.map((t) => t.id)).toContain('share-background-import');

    const regularAvatar = regularTips.find((t) => t.id === 'clay-avatars');
    const approvedAvatar = approvedTips.find((t) => t.id === 'clay-avatars');
    expect(regularAvatar.steps).toHaveLength(3);
    expect(regularAvatar.teaser).not.toContain('מתמונה');
    expect(approvedAvatar.steps).toHaveLength(4);
    expect(approvedAvatar.teaser).toContain('מתמונה');

    const regularWhatsNew = getUnseenWhatsNewTips({
      lastSeenVersion: '0.9.0',
      currentVersion: '0.9.1',
      platform: 'android',
      role: 'user',
    });
    expect(regularWhatsNew.map((t) => t.id)).toEqual([
      'cook-mode',
      'cook-mode-timers',
      'android-widgets',
      'clay-avatars',
    ]);
    expect(regularWhatsNew.find((t) => t.id === 'clay-avatars').steps).toHaveLength(3);

    const approvedWhatsNew = getUnseenWhatsNewTips({
      lastSeenVersion: '0.9.0',
      currentVersion: '0.9.1',
      platform: 'android',
      role: 'approved',
    });
    expect(approvedWhatsNew.map((t) => t.id)).toEqual([
      'cook-mode',
      'cook-mode-timers',
      'android-widgets',
      'share-background-import',
      'clay-avatars',
    ]);
    expect(approvedWhatsNew.find((t) => t.id === 'clay-avatars').steps).toHaveLength(4);
  });

  test('all Hebrew copy in COOKBOOK_TIPS has zero em dashes', () => {
    for (const tip of COOKBOOK_TIPS) {
      expect(tip.title).not.toContain('—');
      expect(tip.teaser).not.toContain('—');
      expect(tip.headline).not.toContain('—');
      for (const step of tip.steps) {
        expect(step).not.toContain('—');
      }
      if (tip.approvedContent) {
        if (tip.approvedContent.teaser) expect(tip.approvedContent.teaser).not.toContain('—');
        if (tip.approvedContent.headline) expect(tip.approvedContent.headline).not.toContain('—');
        for (const step of tip.approvedContent.steps || []) {
          expect(step).not.toContain('—');
        }
      }
    }
  });
});
