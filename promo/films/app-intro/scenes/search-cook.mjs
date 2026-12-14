// Video A, scene 2: search "קציצ" → קציצות של אמא → cooking mode: switch on, servings 4→8,
// tick ingredients, follow the steps → add to my meal.
import { record } from '../../../kit/recorder/recorder.mjs';
import { card } from '../../../kit/recorder/helpers.mjs';

await record(
  import.meta.url,
  async (r) => {
    const { page } = r;
    await r.wait(700);
    const input = page.locator('header-search-bar input.search-input');
    await r.tap(input, { label: 'search', pause: 400 });
    await r.type(input, 'קציצ', { delay: 140 });
    await r.wait(500);
    await r.tap('header-search-bar button.search-button', {
      label: 'search-go',
      pause: 1700,
      noScroll: true,
    });
    r.mark('results');
    await r.tap(card(page, 'קציצות של אמא').locator('.recipe-link'), {
      label: 'open-ktzitzot',
      pause: 1800,
      noScroll: true,
    });
    r.mark('recipe');
    await r.wait(1200);
    // Cooking mode.
    await r.scrollToEl('cook-mode-toggle', { offset: 300, ms: 1300 });
    await r.wait(300);
    r.mark('cook-toggle-visible');
    await r.tap(page.locator('cook-mode-toggle .cook-mode-toggle__slider').first(), {
      label: 'cook-mode',
      pause: 1500,
      noScroll: true,
    });
    r.mark('cook-on');
    const inc = page.locator('#Recipe_component__servings-inc');
    r.mark('servings');
    for (let i = 0; i < 4; i++)
      await r.tap(inc, { label: `servings+${i + 1}`, pause: 330, before: 120, noScroll: true });
    await r.wait(700);
    await r.shot('servings');
    r.mark('ingredients');
    const items = page.locator('.Recipe_component__ingredients-list li');
    await r.scrollToEl(items.nth(0), { offset: 340, ms: 900 });
    for (const i of [0, 1, 2])
      await r.tap(items.nth(i), { label: `tick-${i}`, pause: 450, before: 150, noScroll: true });
    await r.wait(500);
    await r.shot('ticked');
    r.mark('steps');
    const steps = page.locator('.Recipe_component__instruction-list > li');
    await r.scrollToEl(steps.nth(0), { offset: 260, ms: 1400 });
    await r.wait(300);
    await r.tap(steps.nth(1), { label: 'step-2', pause: 1100, noScroll: true });
    await r.tap(steps.nth(2), { label: 'step-3', pause: 1100, noScroll: true });
    await r.shot('steps');
    // Add to my meal from the recipe menu.
    r.mark('to-menu');
    await r.scrollBy(-6000, 1000);
    await r.wait(300);
    await r.tap('.recipe-menu-button', { label: 'menu', pause: 800 });
    await r.tap('#add-to-meal-btn', { label: 'add-to-meal', pause: 1500 });
    r.mark('added');
    await r.shot('added');
  },
  { startPath: '/home' },
);
