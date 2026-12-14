// Video B, scene 5 (continues b4): save family recipes with the heart → "הספרייה שלי" → שמרתי → הכל.
import { record } from '../../../kit/recorder/recorder.mjs';
import { card } from '../../../kit/recorder/helpers.mjs';

await record(
  import.meta.url,
  async (r) => {
    const { page } = r;
    await r.wait(900);
    r.mark('desserts');
    await r.tap(card(page, 'קראמבל תותים').locator('.favorite-btn'), {
      label: 'heart-crumble',
      pause: 1000,
      noScroll: true,
    });
    await r.shot('hearts');
    // Side dishes via the category selector would take several taps; cut to the page instead.
    // Rice recipes via a search for "אורז" — every result has a photo.
    await r.nav('/categories?q=' + encodeURIComponent('אורז'));
    r.mark('side-dishes');
    await r.wait(1000);
    await r.scrollToEl(card(page, 'אורז עם שעועית וגזר'), { offset: 300, ms: 900 });
    await r.wait(300);
    await r.tap(card(page, 'אורז עם שעועית וגזר').locator('.favorite-btn'), {
      label: 'heart-rice',
      pause: 1000,
      noScroll: true,
    });
    // Open the library from the menu.
    await r.scrollBy(-3000, 700);
    await r.tap('button.nav-toggle', { label: 'menu', pause: 900 });
    await r.tap(page.locator('a:visible', { hasText: 'הספרייה שלי' }).first(), {
      label: 'library',
      pause: 1600,
    });
    r.mark('library');
    await r.shot('library');
    await r.tap(page.locator('button:visible, a:visible', { hasText: 'שמרתי' }).first(), {
      label: 'chip-saved',
      pause: 1800,
    });
    r.mark('saved');
    await r.shot('saved');
    await r.tap(page.locator('button:visible, a:visible', { hasText: 'הכל' }).first(), {
      label: 'chip-all',
      pause: 2000,
    });
    r.mark('all');
    await r.shot('all');
  },
  {
    from: 'published',
    startPath: '/categories?category=desserts',
    // מגנום רושה was saved earlier (it sits on page 3 of Desserts on a phone).
    prep: async (page) => {
      await page.evaluate((id) => {
        const u = window.__promoStore.docs.get('users/promo-demo-user');
        u.favorites = [...new Set([...(u.favorites || []), id])];
        window.__promoStore.persist();
      }, 'wG9CbEZre7g3BS84fGnB');
      await page.reload();
      await page.waitForLoadState('networkidle');
    },
  },
);
