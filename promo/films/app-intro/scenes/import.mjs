// App intro: new recipe → import a photo of the handwritten note → the form fills itself.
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
    await page.locator('recipe-import-modal #file-input').setInputFiles(NOTE);
    r.mark('note-selected');
    await r.wait(1200);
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
  },
  { startPath: '/home', sceneOpts: { functionDelayMs: 2600 } },
);
