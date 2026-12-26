/**
 * @jest-environment jsdom
 */

import { jest } from '@jest/globals';
import { AppRouter } from '../../../src/app/core/router.js';

describe('AppRouter', () => {
  let router;
  let mockPushState;
  let mockReplaceState;
  let mockAddEventListener;
  let mockRemoveEventListener;
  let mockDispatchEvent;
  const nativeReplaceState = window.history.replaceState.bind(window.history);
  const setLocationPath = (url) => nativeReplaceState({}, '', url);

  beforeEach(() => {
    // 1. Reset real JSDOM location to '/' before stubbing history methods
    setLocationPath('/');

    // 2. Mock window.history
    mockPushState = jest.fn();
    mockReplaceState = jest.fn();
    jest.spyOn(window.history, 'pushState').mockImplementation(mockPushState);
    jest.spyOn(window.history, 'replaceState').mockImplementation(mockReplaceState);

    // 3. Mock window event listeners
    mockAddEventListener = jest.spyOn(window, 'addEventListener');
    mockRemoveEventListener = jest.spyOn(window, 'removeEventListener');
    mockDispatchEvent = jest.spyOn(window, 'dispatchEvent');

    // 4. Suppress console logs
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});

    // 5. Initialize Router
    router = new AppRouter();

    // IMPORTANT: Register default route to prevent infinite loops during testing
    router.registerRoute('/home', jest.fn());
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('Initialization', () => {
    test('should initialize correctly', () => {
      router.initialize();
      expect(router.isInitialized).toBe(true);
      expect(mockAddEventListener).toHaveBeenCalledWith('popstate', expect.any(Function));
    });

    test('should not initialize twice', () => {
      router.initialize();
      router.initialize();
      expect(mockAddEventListener).toHaveBeenCalledTimes(1);
    });

    test('should navigate to default route if current route is invalid', async () => {
      setLocationPath('/invalid-route');
      router.initialize();
      // Wait for async navigate triggered by initialize
      await new Promise((resolve) => setTimeout(resolve, 0));
      // handleNotFound uses navigate() which uses pushState by default
      expect(mockPushState).toHaveBeenCalledWith(null, '', '/home');
    });

    test('should execute matching route on init', () => {
      setLocationPath('/test');
      const handler = jest.fn();
      router.registerRoute('/test', handler);
      router.initialize();
      expect(handler).toHaveBeenCalled();
      expect(router.getCurrentRoute()).toBe('/test');
    });
  });

  describe('Route Registration', () => {
    test('should register routes', () => {
      const handler = jest.fn();
      router.registerRoute('/test', handler);
      expect(router.hasRoute('/test')).toBe(true);
      expect(router.getRoutes()).toContain('/test');
    });

    test('should throw error for invalid path or handler', () => {
      expect(() => router.registerRoute(123, () => {})).toThrow();
      expect(() => router.registerRoute('/test', 'not a function')).toThrow();
    });

    test('should normalize paths', () => {
      const handler = jest.fn();
      router.registerRoute('test', handler); // Missing leading slash
      expect(router.hasRoute('/test')).toBe(true);
    });
  });

  describe('Navigation', () => {
    beforeEach(() => {
      router.registerRoute('/about', jest.fn());
      router.initialize(); // Navigates to /home usually
    });

    test('should navigate to valid route', async () => {
      const result = await router.navigate('/about');
      expect(result).toBe(true);
      expect(router.getCurrentRoute()).toBe('/about');
      expect(mockPushState).toHaveBeenCalledWith(null, '', '/about');
    });

    test('should replace history when requested', async () => {
      await router.navigate('/about', { replace: true });
      expect(mockReplaceState).toHaveBeenCalledWith(null, '', '/about');
    });

    test('should dispatch spa-navigation event', async () => {
      await router.navigate('/about');
      // Check the last call to dispatchEvent
      const calls = mockDispatchEvent.mock.calls;
      const lastCall = calls[calls.length - 1];
      const event = lastCall[0];

      expect(event.type).toBe('spa-navigation');
      expect(event.detail.path).toBe('/about');
    });

    test('should handle query parameters', async () => {
      await router.navigate('/about?foo=bar');
      expect(router.getCurrentRoute()).toBe('/about');
      expect(mockPushState).toHaveBeenCalledWith(null, '', '/about?foo=bar');
    });
  });

  describe('Parameterized Routes', () => {
    test('should match parameterized routes', async () => {
      const handler = jest.fn();
      router.registerRoute('/recipe/:id', handler);
      router.initialize();

      setLocationPath('/recipe/123');
      await router.navigate('/recipe/123');

      expect(handler).toHaveBeenCalledWith(expect.objectContaining({ id: '123' }));
    });

    test('should handle multiple parameters', async () => {
      const handler = jest.fn();
      router.registerRoute('/category/:cat/item/:id', handler);
      router.initialize();

      await router.navigate('/category/books/item/456');
      expect(handler).toHaveBeenCalledWith(expect.objectContaining({ cat: 'books', id: '456' }));
    });
  });

  describe('Navigation Guards', () => {
    test('should allow navigation if guard returns true', async () => {
      router.registerRoute('/protected', jest.fn());
      router.addNavigationGuard('auth', () => true);

      const result = await router.navigate('/protected');
      expect(result).toBe(true);
    });

    test('should block navigation if guard returns false', async () => {
      router.registerRoute('/protected', jest.fn());
      router.addNavigationGuard('auth', () => false);

      const result = await router.navigate('/protected');
      expect(result).toBe(false);
      expect(mockPushState).not.toHaveBeenCalled();
    });

    test('should remove navigation guards', async () => {
      router.registerRoute('/protected', jest.fn());
      const guard = jest.fn(() => false);
      router.addNavigationGuard('auth', guard);
      router.removeNavigationGuard('auth');

      const result = await router.navigate('/protected');
      expect(result).toBe(true);
    });
  });

  describe('URL Helpers', () => {
    test('buildURL should construct correct URLs', () => {
      const url = router.buildURL('/search', { q: 'test', page: 2 });
      expect(url).toBe('/search?q=test&page=2');
    });

    test('updateParams should update URL without navigation', () => {
      setLocationPath('/search');
      router.currentRoute = '/search';

      router.updateParams({ q: 'updated' });
      expect(mockReplaceState).toHaveBeenCalledWith(null, '', '/search?q=updated');
    });

    test('buildCategoriesParams should construct correct parameters', () => {
      const activeFilters = { favoritesOnly: true };
      const params = router.buildCategoriesParams('main-dishes', 'chicken', activeFilters);
      expect(params).toEqual({
        category: 'main-dishes',
        q: 'chicken',
        favorites: 'true',
      });
    });

    test('updateCategoriesParams should update URL with correct parameters', () => {
      setLocationPath('/categories');
      router.currentRoute = '/categories';

      const activeFilters = { favoritesOnly: true };
      router.updateCategoriesParams('desserts', null, activeFilters);

      expect(mockReplaceState).toHaveBeenCalledWith(
        null,
        '',
        '/categories?category=desserts&favorites=true',
      );
    });

    test('navigateToCategoriesWithParams should navigate with correct parameters', async () => {
      // Register route so it doesn't redirect to default
      router.registerRoute('/categories', jest.fn());

      const activeFilters = { favoritesOnly: false };
      router.navigateToCategoriesWithParams('all', 'pasta', activeFilters);

      // Wait for async navigation
      await new Promise((resolve) => setTimeout(resolve, 0));

      // Expect pushState since it's a navigation
      expect(mockPushState).toHaveBeenCalledWith(null, '', '/categories?q=pasta');
    });
  });

  describe('Error Handling', () => {
    test('should redirect to 404 route if route not found', async () => {
      const notFoundHandler = jest.fn();
      router.registerRoute('/404', notFoundHandler);
      router.initialize();

      await router.navigate('/non-existent');
      expect(notFoundHandler).toHaveBeenCalled();
      expect(router.getCurrentRoute()).toBe('/404');
    });

    test('should redirect to default route if 404 route not defined', async () => {
      router.initialize();
      await router.navigate('/non-existent');
      // Should redirect to /home (default)
      expect(mockPushState).toHaveBeenLastCalledWith(null, '', '/home');
    });

    test('should prevent infinite loop if default route is missing', async () => {
      // Unregister /home (clearing all routes)
      router.routes.clear();

      // Spy on console.error
      const consoleErrorSpy = jest.spyOn(console, 'error');

      // Navigate to missing route
      await router.navigate('/missing');

      expect(consoleErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining('Infinite redirect loop detected'),
      );
    });
  });
});
