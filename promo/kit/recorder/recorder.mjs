// Scripted phone capture at full device resolution.
// Headless Chromium only captures 3x frames at ~7 fps, so during recording the page runs in
// slow motion (JS timers, rAF timestamps, performance/Date.now and CSS/WAAPI animations all
// slowed by SLOW). Frames are stamped in app time and resampled to a constant 30 fps clip.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { BASE, CACHE, FFMPEG, clipDir, sceneId } from '../paths.mjs';

export { BASE };
export const VIEW = { width: 390, height: 844 };
const FPS = 30;
const DRY = !!process.env.DRY;
const SLOW = DRY ? 1 : Number(process.env.SLOW || 5);

// Runs in the page's main world before any app script.
function installTimeDilation() {
  const realPerfNow = performance.now.bind(performance);
  const realDateNow = Date.now;
  const realSetTimeout = window.setTimeout.bind(window);
  const realSetInterval = window.setInterval.bind(window);
  const realRaf = window.requestAnimationFrame.bind(window);
  let scale = 1; // app ms per real ms is 1/scale
  let anchorReal = realPerfNow();
  let anchorApp = anchorReal;
  const appNow = () => anchorApp + (realPerfNow() - anchorReal) / scale;
  const dateOffset = realDateNow() - realPerfNow();
  window.__setTimeScale = (s) => {
    anchorApp = appNow();
    anchorReal = realPerfNow();
    scale = s;
  };
  window.__appNow = appNow;
  performance.now = () => appNow();
  Date.now = () => Math.round(dateOffset + appNow());
  window.setTimeout = (fn, ms = 0, ...a) => realSetTimeout(fn, (ms || 0) * scale, ...a);
  window.setInterval = (fn, ms = 0, ...a) => realSetInterval(fn, (ms || 0) * scale, ...a);
  window.requestAnimationFrame = (cb) => realRaf(() => cb(appNow()));
  // Eased scroll driven by (dilated) rAF, so it slows down with everything else.
  window.__promoScroll = (dy, ms = 700, el = document.scrollingElement, axis = 'y') =>
    new Promise((res) => {
      const prop = axis === 'x' ? 'scrollLeft' : 'scrollTop';
      const start = el[prop];
      const t0 = appNow();
      const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
      const step = () => {
        const k = Math.min(1, (appNow() - t0) / ms);
        el[prop] = start + dy * ease(k);
        if (k < 1) window.requestAnimationFrame(step);
        else res();
      };
      window.requestAnimationFrame(step);
    });
  // Headless has no screen wake lock; the cook-mode toggle needs one to switch on.
  try {
    const sentinel = {
      released: false,
      type: 'screen',
      release: async () => {
        sentinel.released = true;
      },
      addEventListener() {},
      removeEventListener() {},
      onrelease: null,
    };
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: {
        request: async () => {
          sentinel.released = false;
          return sentinel;
        },
      },
    });
  } catch {}
  const st = document.createElement('style');
  st.textContent =
    '::-webkit-scrollbar{display:none} html{scrollbar-width:none} *{caret-color:transparent;-webkit-tap-highlight-color:transparent}';
  document.addEventListener('DOMContentLoaded', () => document.head.appendChild(st));
}

// Whether the app is visibly loading: the page-transition spinner or skeleton recipe cards on screen.
// Kept cheap — it runs before every frame.
const BUSY_PROBE = `() => {
  if (document.querySelector('.page-loading')) return true;
  // (A grid's isLoading flag stays true after it loads, so only what is visible counts.)
  for (const h of document.querySelectorAll('recipe-presentation-grid, recipe-strip')) {
    for (const c of h.shadowRoot ? h.shadowRoot.querySelectorAll('recipe-card') : []) {
      if (!c.shadowRoot || !c.shadowRoot.querySelector('.recipe-card.loading')) continue;
      const r = c.getBoundingClientRect();
      if (r.width > 0 && r.bottom > 0 && r.top < innerHeight) return true;
    }
  }
  return false;
}`;

const withTimeout = (p, ms) =>
  Promise.race([
    p,
    new Promise((_, rej) => setTimeout(() => rej(new Error('capture timeout')), ms)),
  ]);

// Records one scene. `sceneUrl` is the scene file's import.meta.url (it names the film and scene);
// `from` continues from another scene of the same film (its saved store + uploads).
export async function record(sceneUrl, scene, opts = {}) {
  const { film, scene: name } = sceneId(sceneUrl);
  const OUTDIR = clipDir(film);
  fs.mkdirSync(OUTDIR, { recursive: true });
  const {
    overlay = {},
    sceneOpts = {},
    startPath = '/home',
    viewport = VIEW,
    dsf = 3,
    prep,
    tail = 500,
    from,
  } = opts;
  // Continue from the saved end state of another scene (store + uploaded files).
  const state = from
    ? JSON.parse(fs.readFileSync(path.join(OUTDIR, `${from}.state.json`), 'utf8'))
    : null;
  const reset = !state;
  const browser = await chromium.launch({
    channel: 'chromium',
    args: ['--font-render-hinting=none'],
  });
  const ctx = await browser.newContext({
    viewport,
    deviceScaleFactor: dsf,
    isMobile: viewport.width < 600,
    hasTouch: true,
    locale: 'he-IL',
    serviceWorkers: 'block',
  });
  await ctx.addInitScript(
    ({ s, state }) => {
      const fresh = !sessionStorage.getItem('__promo_inited');
      sessionStorage.setItem('__promo_inited', '1');
      if (fresh && state) {
        if (state.store) sessionStorage.setItem('__promo_store_v1', state.store);
        if (state.uploads) sessionStorage.setItem('__promo_uploads_v1', state.uploads);
      }
      window.__PROMO_SCENE__ = fresh ? s : { ...s, reset: false };
    },
    { s: { reset, overlay, ...sceneOpts }, state },
  );
  await ctx.addInitScript(installTimeDilation);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => {
    if (!/reading 'scope'/.test(e.message)) errors.push(e.message);
  });
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 300));
  });
  await page.goto(BASE + startPath);
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  if (prep) await prep(page);
  await page.waitForTimeout(1000);

  const dir = path.join(CACHE, 'frames', film, name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Animation.enable');

  // Switch to slow motion and start the capture loop.
  await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 / SLOW });
  await page.evaluate((s) => window.__setTimeScale(s), SLOW);
  const r0 = Date.now();
  const appT = () => (Date.now() - r0) / 1000 / SLOW; // seconds of app time
  const frames = [];
  let capturing = true;
  const clip = { x: 0, y: 0, width: viewport.width, height: viewport.height, scale: dsf };
  let shotN = 0;
  const dryShot = async (label) => {
    if (!DRY) return;
    fs.mkdirSync(path.join(CACHE, 'dry', film), { recursive: true });
    await page.screenshot({
      path: path.join(
        CACHE,
        'dry',
        film,
        `${name}-${String(++shotN).padStart(2, '0')}-${(label || '').replace(/[^a-z0-9]+/gi, '_')}.png`,
      ),
    });
  };
  // Spans when the app shows its page-loading spinner, so the edit can cut around them.
  const busy = [];
  let busyFrom = null;
  const loop = (async () => {
    while (capturing && !DRY) {
      const t = appT();
      try {
        // The clip is in document coordinates, so it follows the scroll position.
        const { result } = await withTimeout(
          cdp.send('Runtime.evaluate', {
            expression: `[scrollX, scrollY, (${BUSY_PROBE})()]`,
            returnByValue: true,
          }),
          8000,
        );
        const [sx, sy, isBusy] = result.value;
        const { data } = await withTimeout(
          cdp.send('Page.captureScreenshot', {
            format: 'jpeg',
            quality: 93,
            optimizeForSpeed: true,
            clip: { ...clip, x: sx, y: sy },
          }),
          8000,
        );
        const file = path.join(dir, `${String(frames.length).padStart(6, '0')}.jpg`);
        fs.writeFileSync(file, Buffer.from(data, 'base64'));
        frames.push({ t, file });
        lastFrameAt = Date.now();
        if (isBusy && busyFrom === null) busyFrom = t;
        if (!isBusy && busyFrom !== null) {
          busy.push({ type: 'busy', t: busyFrom, until: t });
          busyFrom = null;
        }
      } catch (e) {
        if (!capturing) break;
        if (!/timeout|context|navigat/i.test(e.message)) throw e;
      }
    }
  })();

  // Stall watchdog: abort the scene if no frame has been captured for 45 s (real time).
  let lastFrameAt = Date.now();
  const watchdog = setInterval(() => {
    if (!DRY && Date.now() - lastFrameAt > 45000) {
      console.error(`${name}: STALL — no frame for 45 s, aborting`);
      process.exit(3);
    }
  }, 5000);
  // A full reload mid-take stalls the screenshot loop; scenes must use r.nav() instead.
  page.goto = async () => {
    throw new Error('page.goto() during a take stalls the capture — use r.nav(path)');
  };
  const events = [];
  const realWait = (appMs) => page.waitForTimeout(appMs * SLOW);
  const resolve = (target) => (typeof target === 'string' ? page.locator(target).first() : target);
  const api = {
    page,
    cdp,
    SLOW,
    wait: realWait,
    now: appT,
    mark: (label, extra = {}) => events.push({ type: 'mark', label, t: appT(), ...extra }),
    shot: (label) => dryShot(label),
    async box(target) {
      const loc = resolve(target);
      const b = await loc.boundingBox();
      if (!b) throw new Error(`no box for ${target}`);
      return b;
    },
    async tap(target, { label, pause = 700, before = 250, position, noScroll = false } = {}) {
      const loc = resolve(target);
      if (!noScroll) await loc.scrollIntoViewIfNeeded();
      const b = await loc.boundingBox();
      if (!b) throw new Error(`tap: no box for ${label || target}`);
      const x = position ? b.x + position.x : b.x + b.width / 2;
      const y = position ? b.y + position.y : b.y + b.height / 2;
      await realWait(before);
      events.push({ type: 'tap', label, t: appT(), x, y });
      await page.touchscreen.tap(x, y);
      await realWait(pause);
      await dryShot(label);
      return { x, y };
    },
    async tapXY(x, y, { label, pause = 700 } = {}) {
      events.push({ type: 'tap', label, t: appT(), x, y });
      await page.touchscreen.tap(x, y);
      await realWait(pause);
    },
    async scrollBy(dy, ms = 800, selector) {
      events.push({ type: 'scroll', t: appT(), dy, ms });
      await page.evaluate(
        ([d, m, sel]) => window.__promoScroll(d, m, sel ? document.querySelector(sel) : undefined),
        [dy, ms, selector],
      );
    },
    // In-app navigation (no reload; a reload mid-capture stalls the screenshot loop).
    async nav(pathname, settle = 1200) {
      events.push({ type: 'nav', t: appT(), path: pathname });
      await page.evaluate((p) => window.spa.router.navigate(p), pathname);
      await realWait(settle);
    },
    async scrollX(selector, dx, ms = 900) {
      events.push({ type: 'scrollX', t: appT(), dx, ms });
      await page.evaluate(
        ([sel, d, m]) => window.__promoScroll(d, m, document.querySelector(sel), 'x'),
        [selector, dx, ms],
      );
    },
    async scrollToEl(target, { offset = 140, ms = 900 } = {}) {
      const b = await api.box(target);
      await api.scrollBy(b.y - offset, ms);
    },
    async type(target, text, { delay = 95 } = {}) {
      const loc = resolve(target);
      events.push({ type: 'type', t: appT(), text });
      await loc.pressSequentially(text, { delay: delay * SLOW });
    },
  };

  let failed = null;
  try {
    await scene(api);
    await realWait(tail);
  } catch (e) {
    failed = e;
  }
  capturing = false;
  clearInterval(watchdog);
  await loop.catch(() => {});
  if (busyFrom !== null) busy.push({ type: 'busy', t: busyFrom, until: appT() });
  if (!failed) {
    const endState = await page.evaluate(() => ({
      store: sessionStorage.getItem('__promo_store_v1'),
      uploads: sessionStorage.getItem('__promo_uploads_v1'),
    }));
    fs.writeFileSync(path.join(OUTDIR, `${name}.state.json`), JSON.stringify(endState));
  }
  if (failed) {
    await page.screenshot({ path: path.join(OUTDIR, `${name}.FAILED.png`) }).catch(() => {});
    await browser.close();
    console.log(`${name}: FAILED`, failed.message, 'errors:', errors.slice(0, 5));
    throw failed;
  }
  if (DRY) {
    await dryShot('end');
    await browser.close();
    console.log(`${name}: dry run ok, ${events.length} events, errors:`, errors.slice(0, 5));
    return { events, errors };
  }
  await browser.close();

  const tEnd = frames.at(-1).t;
  const n = Math.floor(tEnd * FPS);
  const list = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const t = i / FPS;
    while (j + 1 < frames.length && frames[j + 1].t <= t) j++;
    list.push(frames[j].file);
  }
  const concat = path.join(dir, 'list.txt');
  fs.writeFileSync(
    concat,
    list.map((f) => `file '${f}'\nduration ${1 / FPS}`).join('\n') + `\nfile '${list.at(-1)}'\n`,
  );
  const out = path.join(OUTDIR, `${name}.mp4`);
  execFileSync(FFMPEG, [
    '-y',
    '-loglevel',
    'error',
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    concat,
    '-r',
    String(FPS),
    '-vf',
    'format=yuv420p',
    '-c:v',
    'libx264',
    '-preset',
    'slow',
    '-crf',
    '14',
    '-movflags',
    '+faststart',
    out,
  ]);
  const meta = {
    name,
    fps: FPS,
    durationSec: n / FPS,
    frames: n,
    captured: frames.length,
    viewport,
    dsf,
    slow: SLOW,
    events: [...events, ...busy].sort((a, b) => a.t - b.t),
    errors,
  };
  fs.writeFileSync(path.join(OUTDIR, `${name}.json`), JSON.stringify(meta, null, 1));
  console.log(
    `${name}: ${(n / FPS).toFixed(1)}s app-time, ${frames.length} shots (${(frames.length / tEnd).toFixed(1)}/s app), ${events.length} events, ${errors.length} errors`,
  );
  if (errors.length) console.log('  errors:', errors.slice(0, 5));
  return meta;
}
