// Video B, scene 4 (continues b3): back as the author — the cake is published, and it's in Desserts.
import { record } from '../../../kit/recorder/recorder.mjs';
import { recipeIdByName, card } from '../../../kit/recorder/helpers.mjs';
const cakeId = recipeIdByName('my-library', 'approve', 'פוסטרה');

await record(
  import.meta.url,
  async (r) => {
    const { page } = r;
    const badge = page.locator('recipe-component status-badge').first();
    await badge.waitFor({ state: 'visible' });
    const bb = await r.box(badge);
    r.mark('published-badge', { x: bb.x + bb.width / 2, y: bb.y + bb.height / 2 });
    await r.wait(2200);
    // To Desserts via the category label on the page header.
    await r.nav('/categories?category=desserts');
    r.mark('desserts');
    await r.wait(1500);
    const cake = card(page, 'פוסטרה');
    await r.shot('desserts');
    const b = await r.box(cake);
    r.mark('cake-card', { x: b.x + b.width / 2, y: b.y + b.height / 2, box: b });
    await r.wait(1800);
  },
  { from: 'approve', startPath: `/recipe/${cakeId}` },
);
