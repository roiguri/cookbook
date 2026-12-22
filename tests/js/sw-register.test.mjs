import { jest } from '@jest/globals';
import { showUpdateBanner, handlePreloadError } from 'src/js/sw-register.js';

describe('sw-register deploy recovery (#370)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    window.sessionStorage.clear();
  });

  describe('showUpdateBanner', () => {
    it('renders the Hebrew update banner once and wires reload + dismiss', () => {
      const onReload = jest.fn();
      const banner = showUpdateBanner({ onReload });

      expect(banner).not.toBeNull();
      expect(document.getElementById('sw-update-banner')).toBe(banner);
      expect(banner.textContent).toContain('גרסה חדשה של האתר זמינה');

      // Idempotent: second call returns the existing banner without duplicating.
      expect(showUpdateBanner({ onReload })).toBe(banner);
      expect(document.querySelectorAll('#sw-update-banner')).toHaveLength(1);

      banner.querySelector('.sw-update-banner__reload').click();
      expect(onReload).toHaveBeenCalledTimes(1);

      banner.querySelector('.sw-update-banner__dismiss').click();
      expect(document.getElementById('sw-update-banner')).toBeNull();
    });
  });

  describe('handlePreloadError', () => {
    it('reloads once on vite:preloadError and prevents infinite reload loops', () => {
      const reload = jest.fn();
      const firstEvent = { preventDefault: jest.fn() };
      const secondEvent = { preventDefault: jest.fn() };

      expect(handlePreloadError(firstEvent, { reload })).toBe(true);
      expect(firstEvent.preventDefault).toHaveBeenCalledTimes(1);
      expect(reload).toHaveBeenCalledTimes(1);

      // Second consecutive preload error in same session does NOT loop.
      expect(handlePreloadError(secondEvent, { reload })).toBe(false);
      expect(secondEvent.preventDefault).not.toHaveBeenCalled();
      expect(reload).toHaveBeenCalledTimes(1);
    });
  });
});
