// Video B, scene 1: empty "On your list" → new recipe → import the handwritten note → form fills
// → add the cake photo → save to "To try" (private).
import { record } from '../../../kit/recorder/recorder.mjs';
import { asset } from '../../../kit/recorder/helpers.mjs';
const NOTE = asset('note.jpg');
const CAKE = asset('cake.jpg');

await record(
  import.meta.url,
  async (r) => {
    const { page } = r;
    await r.wait(700);
    await r.scrollToEl('#next-recipes-section', { offset: 110, ms: 900 });
    r.mark('list-empty');
    await r.wait(1300);
    await r.tap('#next-add-tile', { label: 'add-tile', pause: 1400 });
    r.mark('propose-page');
    await r.tap('#action-import', { label: 'import', pause: 1100 });
    r.mark('import-modal');
    // A link works too: show the link tab for a moment, then switch to a photo.
    await r.tap('recipe-import-modal #tab-url', { label: 'tab-url', pause: 1500, noScroll: true });
    r.mark('url-tab');
    await r.shot('url-tab');
    await r.tap('recipe-import-modal #tab-image', {
      label: 'tab-image',
      pause: 900,
      noScroll: true,
    });
    // Tapping the camera area opens the phone's camera; the edit simulates it while the app waits here.
    const chooser = page.waitForEvent('filechooser');
    await r.tap('recipe-import-modal #upload-view', {
      label: 'camera-open',
      pause: 0,
      noScroll: true,
    });
    const fc = await chooser;
    r.mark('camera');
    await r.wait(3000);
    await fc.setFiles(NOTE);
    r.mark('photo-taken');
    await r.wait(600);
    await r.shot('photo-taken');
    r.mark('note-selected');
    await r.wait(1300);
    await r.tap('recipe-import-modal #extract-btn', { label: 'extract', pause: 400 });
    r.mark('game');
    await r.shot('game');
    await page.getByText('צפה במתכון').first().waitFor({ state: 'visible' });
    r.mark('ready');
    await r.wait(600);
    await r.tap(page.getByText('צפה במתכון').first(), { label: 'view-recipe', pause: 1400 });
    r.mark('form-filled');
    await r.wait(800);
    await r.scrollBy(900, 1600);
    await r.wait(500);
    await r.shot('form-mid');
    await r.scrollBy(1100, 1600);
    await r.wait(500);
    await r.shot('form-low');
    // Photos: add the cake picture.
    const imgs = page.locator('#recipe-images');
    await r.scrollToEl(imgs, { offset: 160, ms: 1400 });
    await r.wait(400);
    await page.locator('#recipe-images input[type=file]').first().setInputFiles(CAKE);
    r.mark('cake-added');
    await r.wait(1600);
    await r.shot('cake-added');
    await r.tap('#action-submit', { label: 'save', pause: 1200 });
    r.mark('save-choice');
    await r.wait(900);
    // Defaults for an import: "not yet" (To try) and "only me". Point at them, then save.
    await r.tap(page.locator('.save-opt', { hasText: 'עוד לא' }), {
      label: 'not-yet',
      pause: 700,
      noScroll: true,
    });
    await r.tap(page.locator('.approve-button:visible', { hasText: 'שמירה' }), {
      label: 'save-confirm',
      pause: 1800,
    });
    r.mark('saved');
    await r.shot('after-save');
    // Back home: the cake now waits in "On your list".
    await r.tap('header a:has-text("Our Kitchen")', { label: 'logo-home', pause: 1500 });
    await r.scrollToEl('#next-recipes-section', { offset: 110, ms: 900 });
    r.mark('list-has-cake');
    await r.wait(1800);
  },
  {
    startPath: '/home',
    sceneOpts: { functionDelayMs: 2600, newIds: { recipes: ['4PostreChajaFamily01'] } },
  },
);
