// Video B, scene 3 (continues b2): the manager approves the cake. Only a close-up is used in the edit.
import { record } from '../../../kit/recorder/recorder.mjs';

await record(
  import.meta.url,
  async (r) => {
    const { page } = r;
    await r.wait(800);
    await r.scrollToEl('#pending-recipes', { offset: 90, ms: 1 });
    await r.wait(800);
    await r.shot('queue');
    const show = page.locator('#pending-recipes-list').getByText('הצג').first();
    await r.tap(show, { label: 'show', pause: 1800 });
    r.mark('preview');
    await r.shot('preview');
    // Scroll the preview smoothly down to the approve button, hold, then approve.
    await page.evaluate(() => {
      const find = (root) => {
        for (const el of root.querySelectorAll('*')) {
          const cs = getComputedStyle(el);
          if (el.scrollHeight > el.clientHeight + 40 && /(auto|scroll)/.test(cs.overflowY))
            return el;
          if (el.shadowRoot) {
            const hit = find(el.shadowRoot);
            if (hit) return hit;
          }
        }
        return null;
      };
      window.__modalScroller =
        find(document.querySelector('recipe-preview-modal').shadowRoot) ||
        find(document.querySelector('recipe-preview-modal'));
    });
    const dist = await page.evaluate(() =>
      window.__modalScroller
        ? window.__modalScroller.scrollHeight - window.__modalScroller.clientHeight
        : -1,
    );
    if (dist < 0) throw new Error('modal scroller not found');
    r.mark('modal-scroll');
    await page.evaluate((d) => window.__promoScroll(d, 1600, window.__modalScroller), dist);
    await r.wait(1300);
    r.mark('approve-visible');
    await r.shot('approve-visible');
    await r.tap(page.locator('recipe-preview-modal #approve-button'), {
      label: 'approve',
      pause: 1800,
      noScroll: true,
      before: 400,
    });
    const dlg = page.getByText('פורסם בספר המשפחתי').first();
    const db = await r.box(dlg);
    r.mark('approved', { x: db.x + db.width / 2, y: db.y + db.height / 2 });
    await r.shot('approved');
    await r.wait(1200);
  },
  {
    from: 'cook-share',
    startPath: '/dashboard',
    sceneOpts: { uid: 'promo-manager', displayName: 'מנהל הספר' },
  },
);
