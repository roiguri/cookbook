// Video A post-credits: a peek at the hidden games corner (how to get there is not shown).
import { record } from '../../../kit/recorder/recorder.mjs';

await record(
  import.meta.url,
  async (r) => {
    await r.wait(900);
    r.mark('games');
    await r.wait(1200);
    await r.scrollBy(520, 2600);
    r.mark('scrolled');
    await r.wait(1400);
  },
  { startPath: '/games' },
);
