// Video A, scene 3 (continues a2): add אורז של אבא from Side dishes → my meal → shopping list.
import { record } from '../../../kit/recorder/recorder.mjs';
import { card } from '../../../kit/recorder/helpers.mjs';

await record(
  import.meta.url,
  async (r) => {
    const { page } = r;
    await r.wait(700);
    const rice = card(page, 'אורז של אבא');
    await r.scrollToEl(rice, { offset: 300, ms: 1300 });
    await r.wait(300);
    await r.tap(rice.locator('.add-to-meal-btn'), {
      label: 'add-rice',
      pause: 1500,
      noScroll: true,
    });
    r.mark('rice-added');
    await r.shot('rice-added');
    await r.tap(page.locator('button[aria-label="סגור"]:visible').first(), {
      label: 'close-dialog',
      pause: 700,
      noScroll: true,
    });
    await r.nav('/my-meal');
    r.mark('my-meal');
    await r.wait(1500);
    await r.shot('my-meal');
    await r.tap('#toggle-ingredients-btn', { label: 'ingredients', pause: 1800 });
    r.mark('drawer');
    await r.shot('drawer');
    await r.wait(800);
  },
  { from: 'search-cook', startPath: '/categories?category=side-dishes' },
);
