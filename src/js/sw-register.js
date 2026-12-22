const PRELOAD_RELOAD_KEY = 'cookbook:preload-reload';
const UPDATE_BANNER_ID = 'sw-update-banner';

/**
 * Show a non-intrusive bottom toast inviting the user to reload after a new
 * deploy activates in an already-open tab. Never force-reloads mid-edit so
 * unsaved recipe forms are preserved.
 *
 * @param {{ onReload?: () => void }} [options]
 * @returns {HTMLElement | null}
 */
export function showUpdateBanner({ onReload = () => window.location.reload() } = {}) {
  if (typeof document === 'undefined' || !document.body) return null;
  const existing = document.getElementById(UPDATE_BANNER_ID);
  if (existing) return existing;

  const banner = document.createElement('div');
  banner.id = UPDATE_BANNER_ID;
  banner.className = 'sw-update-banner';
  banner.setAttribute('role', 'status');
  banner.setAttribute('aria-live', 'polite');

  const text = document.createElement('span');
  text.className = 'sw-update-banner__text';
  text.textContent = 'גרסה חדשה של האתר זמינה';

  const reloadBtn = document.createElement('button');
  reloadBtn.type = 'button';
  reloadBtn.className = 'sw-update-banner__reload';
  reloadBtn.textContent = 'טעינה מחדש';
  reloadBtn.addEventListener('click', () => onReload());

  const dismissBtn = document.createElement('button');
  dismissBtn.type = 'button';
  dismissBtn.className = 'sw-update-banner__dismiss';
  dismissBtn.setAttribute('aria-label', 'סגור');
  dismissBtn.textContent = '✕';
  dismissBtn.addEventListener('click', () => banner.remove());

  banner.append(text, reloadBtn, dismissBtn);
  document.body.appendChild(banner);
  return banner;
}

/**
 * Recover once when Vite fails to load a hashed JS chunk that was replaced by
 * a newer deploy. Guarded with `sessionStorage` so a genuine network outage
 * never causes a reload loop.
 *
 * @param {Event} event
 * @param {{ reload?: () => void, storage?: Storage }} [options]
 * @returns {boolean} true if a recovery reload was triggered
 */
export function handlePreloadError(
  event,
  { reload = () => window.location.reload(), storage = window.sessionStorage } = {},
) {
  try {
    if (storage?.getItem(PRELOAD_RELOAD_KEY) === '1') {
      return false;
    }
    storage?.setItem(PRELOAD_RELOAD_KEY, '1');
  } catch {
    // Ignore storage quota/privacy errors; still attempt one reload.
  }
  event?.preventDefault?.();
  reload();
  return true;
}

/**
 * Wire up deploy-recovery listeners for open tabs:
 * 1. Clear the one-shot preload-reload flag on a clean page boot.
 * 2. Auto-recover stale lazy-loaded chunks on `vite:preloadError`.
 * 3. Register `/service-worker.js`, re-check on tab focus (`visibilitychange`),
 *    and show the update banner when a newer deploy takes over an existing tab.
 */
export function initServiceWorkerAndDeployRecovery() {
  if (typeof window === 'undefined') return;

  // Clean boot succeeded -> allow future deploys to auto-recover once.
  try {
    window.sessionStorage?.removeItem(PRELOAD_RELOAD_KEY);
  } catch {
    // Ignore storage errors in restricted contexts.
  }

  window.addEventListener('vite:preloadError', (event) => {
    handlePreloadError(event);
  });

  if (!('serviceWorker' in navigator)) return;

  // Capture whether this tab already had a controlling worker at boot so
  // first-time visitors don't see a false "new version available" banner.
  const hadController = Boolean(navigator.serviceWorker.controller);
  let bannerShown = false;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || bannerShown) return;
    bannerShown = true;
    showUpdateBanner();
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/service-worker.js').then(
      (registration) => {
        if (registration?.scope) {
          console.log('ServiceWorker registration successful with scope: ', registration.scope);
        }
        // Re-check for a new deploy when a tab left open is foregrounded again.
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            registration?.update?.().catch(() => {});
          }
        });
      },
      (err) => {
        console.log('ServiceWorker registration failed: ', err);
      },
    );
  });
}

initServiceWorkerAndDeployRecovery();
