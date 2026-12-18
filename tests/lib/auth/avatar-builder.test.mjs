import { jest } from '@jest/globals';
import {
  CURATED_AVATARS,
  getCuratedAvatarIdFromUrl,
  getCuratedAvatarUrl,
  isCuratedAvatarUrl,
} from 'src/js/utils/avatar/avatar-catalog.js';
import { isBuiltAvatarUrl } from 'src/js/utils/avatar/avatar-url.js';
import 'src/lib/auth/avatar-builder/avatar-builder.js';

function mount({ avatarUrl = null, customAvatarUrl = null } = {}) {
  const el = document.createElement('avatar-builder');
  if (customAvatarUrl !== undefined) el.customAvatarUrl = customAvatarUrl;
  if (avatarUrl !== undefined) el.avatarUrl = avatarUrl;
  document.body.appendChild(el);
  const $ = (sel) => el.shadowRoot.querySelector(sel);
  const $$ = (sel) => [...el.shadowRoot.querySelectorAll(sel)];
  return { el, $, $$ };
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('curated clay avatar catalog', () => {
  it('exposes 24 unique curated avatars across people, food, and animals', () => {
    expect(CURATED_AVATARS).toHaveLength(24);
    const ids = new Set(CURATED_AVATARS.map((a) => a.id));
    expect(ids.size).toBe(24);
    expect(CURATED_AVATARS.filter((a) => a.category === 'people')).toHaveLength(12);
    expect(CURATED_AVATARS.filter((a) => a.category === 'food')).toHaveLength(8);
    expect(CURATED_AVATARS.filter((a) => a.category === 'animals')).toHaveLength(4);
  });

  it('hides visible labels for people and shows them for food and animals', () => {
    expect(CURATED_AVATARS.filter((a) => a.category === 'people').every((a) => !a.showLabel)).toBe(
      true,
    );
    expect(CURATED_AVATARS.filter((a) => a.category !== 'people').every((a) => a.showLabel)).toBe(
      true,
    );
  });

  it('resolves curated avatar URLs and treats them as full-bleed built avatars', () => {
    const url = getCuratedAvatarUrl('lemon-grumpy');
    expect(url).toBe('/assets/avatars/lemon-grumpy.jpg');
    expect(getCuratedAvatarIdFromUrl(url)).toBe('lemon-grumpy');
    expect(
      getCuratedAvatarIdFromUrl('https://example.com/assets/avatars/puppy-chef.jpg?v=123'),
    ).toBe('puppy-chef');
    expect(isCuratedAvatarUrl(url)).toBe(true);
    expect(isBuiltAvatarUrl(url)).toBe(true);
    expect(getCuratedAvatarIdFromUrl('https://example.com/unknown.jpg')).toBeNull();
  });
});

describe('<avatar-builder>', () => {
  it('renders all 24 curated clay avatars and shows labels only on food & animals', () => {
    const { el, $$ } = mount();
    expect($$('.tile[data-avatar-id]')).toHaveLength(24);
    expect($$('.tile-label')).toHaveLength(12); // 8 food + 4 animals
    expect(el.hasUnsavedChanges).toBe(false);
  });

  it('immediately dispatches avatar-builder-save when tapping a different curated avatar', () => {
    const { el, $ } = mount({ avatarUrl: getCuratedAvatarUrl('chef-glasses') });
    const onSave = jest.fn();
    el.addEventListener('avatar-builder-save', (e) => onSave(e.detail));

    $('.tile[data-avatar-id="lemon-grumpy"]').click();

    expect(onSave).toHaveBeenCalledWith({
      avatarId: 'lemon-grumpy',
      avatarUrl: '/assets/avatars/lemon-grumpy.jpg',
    });
    expect($('#preview-title').textContent).toBe('לימון חמוץ');

    el.markSaved('/assets/avatars/lemon-grumpy.jpg');
    expect($('.tile[data-avatar-id="lemon-grumpy"]').classList.contains('selected')).toBe(true);
  });

  it('pins a user custom/generated avatar so switching presets never hides it', () => {
    const customUrl =
      'https://firebasestorage.googleapis.com/v0/b/x/o/user-avatars%2Fu1.png?alt=media';
    const { el, $ } = mount({ avatarUrl: customUrl, customAvatarUrl: customUrl });
    const onSave = jest.fn();
    el.addEventListener('avatar-builder-save', (e) => onSave(e.detail));

    expect($('#custom-section').hidden).toBe(false);
    expect($('#custom-avatar-btn').classList.contains('selected')).toBe(true);

    // Switch to a curated preset
    $('.tile[data-avatar-id="puppy-chef"]').click();
    el.markSaved('/assets/avatars/puppy-chef.jpg', customUrl);
    expect($('#custom-section').hidden).toBe(false);
    expect($('#custom-avatar-btn').classList.contains('selected')).toBe(false);

    // Switch back to the pinned custom avatar in 1 tap
    $('#custom-avatar-btn').click();
    expect(onSave).toHaveBeenLastCalledWith({
      avatarId: null,
      avatarUrl: customUrl,
    });
  });
});
