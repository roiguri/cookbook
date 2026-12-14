// Video B, scene 2 (continues b1): open the cake from "On your list" → cooking mode → mark tested
// → send to the family book (pending).
import { record } from '../../../kit/recorder/recorder.mjs';

await record(
  import.meta.url,
  async (r) => {
    const { page } = r;
    await r.scrollToEl('#next-recipes-section', { offset: 110, ms: 1 });
    await r.wait(900);
    const card = page.locator('#next-recipes-strip recipe-card').first();
    await r.tap(card.locator('.recipe-link'), { label: 'open-cake', pause: 1600 });
    r.mark('recipe-page');
    await r.wait(600);
    // Cooking mode, briefly.
    await r.scrollToEl('cook-mode-toggle', { offset: 330, ms: 1200 });
    await r.wait(300);
    await r.tap(page.locator('cook-mode-toggle .cook-mode-toggle__slider').first(), {
      label: 'cook-mode',
      pause: 1400,
      noScroll: true,
    });
    r.mark('cook-on');
    await r.shot('cook-on');
    await r.scrollBy(-2000, 1100);
    await r.wait(500);
    // Owner menu → mark tested.
    await r.tap('.recipe-menu-button', { label: 'menu', pause: 900 });
    r.mark('menu-open');
    await r.shot('menu');
    await r.tap('#mark-tested-btn', { label: 'mark-tested', pause: 1800 });
    r.mark('tested');
    await r.shot('tested');
    // Owner menu → send to the family book.
    await r.tap('.recipe-menu-button', { label: 'menu2', pause: 900 });
    await r.tap('#submit-recipe-btn', { label: 'submit', pause: 1100 });
    r.mark('confirm-submit');
    await r.tap(page.locator('.approve-button:visible', { hasText: 'שליחה' }), {
      label: 'confirm-send',
      pause: 1800,
    });
    r.mark('pending');
    await r.shot('pending');
    await r.wait(1200);
  },
  { from: 'import-save', startPath: '/home' },
);
