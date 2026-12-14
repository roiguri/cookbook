// Video A, scene 1: home → swipe the category jars → Desserts → the grid.
import { record } from '../../../kit/recorder/recorder.mjs';

await record(
  import.meta.url,
  async (r) => {
    const { page } = r;
    await r.wait(800);
    await r.scrollToEl('#category-tiles', { offset: 260, ms: 900 });
    await r.wait(400);
    await r.scrollX('#category-tiles', 330, 1100);
    await r.wait(500);
    await r.tap('a.category-tile[href*="desserts"]', {
      label: 'desserts',
      pause: 1700,
      noScroll: true,
    });
    r.mark('desserts-grid');
    await r.wait(600);
    await r.scrollBy(820, 1700);
    await r.wait(900);
    await r.shot('grid');
  },
  { startPath: '/home' },
);
