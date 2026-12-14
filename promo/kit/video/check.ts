// Edit checks for every film (or the ones named): npx tsx kit/video/check.ts [film...]
// - a caption stays up at least max(1.6 s, 0.4 s × words + 0.9 s)
// - no segment shows the app loading for longer than SPINNER_MAX (spans logged by the recorder)
// Exits 1 on any failure.
import { sectionLayout, XF } from './src/components/PhoneSection';
import { segFrames } from './src/components/Screen';
import { FILMS } from './src/films';
import { FPS } from './src/theme';
import { busySpans } from './src/timeline';

const SPINNER_MAX = 0.45; // seconds of visible loading a segment may show
import { Segment } from './src/types';

function check(name: string, segs: Segment[]) {
  const { starts, total } = sectionLayout(segs);
  let fails = 0;
  console.log(`\n${name}: phone section ${(total / FPS).toFixed(1)} s`);
  // No segment may dwell on a loading state. A brief transition right after a tap (under
  // SPINNER_MAX) is how the app really behaves, so it is only noted.
  segs.forEach((s, i) => {
    for (const [a, b] of busySpans(s.clip)) {
      // A freeze-frame hold on a frame inside the span shows the loading state for the whole hold.
      const frozen = s.hold && s.to > a && s.to < b ? s.hold : 0;
      const overlap = Math.min(b, s.to) - Math.max(a, s.from) + frozen;
      if (overlap <= 0.05) continue;
      // Freezing on a loading frame always reads as a hang.
      const long = overlap > SPINNER_MAX || frozen > 0;
      if (long) fails++;
      console.log(
        `${long ? 'FAIL' : 'note'} seg${i} ${s.clip} shows loading ${a.toFixed(2)}–${b.toFixed(2)} s (${overlap.toFixed(2)} s)${long ? ' — cut with ready()' : ''}`,
      );
    }
  });
  segs.forEach((s, i) => {
    const list = s.captions || [];
    list.forEach((c, j) => {
      const segEnd = (k: number) =>
        starts[k] + segFrames(segs[k]) - (k < segs.length - 1 && !segs[k + 1].cut ? XF : 0);
      const from = starts[i] + Math.round(c.at * FPS);
      const next = j + 1 < list.length ? starts[i] + Math.round(list[j + 1].at * FPS) : null;
      const end = c.span
        ? segEnd(i + c.span)
        : c.dur !== undefined
          ? from + Math.round(c.dur * FPS)
          : (next ?? segEnd(i));
      const dur = (end - from) / FPS;
      const words = c.text.split(/\s+/).filter(Boolean).length;
      const need = Math.max(1.6, 0.4 * words + 0.9);
      const ok = dur >= need;
      if (!ok) fails++;
      console.log(
        `${ok ? ' ok ' : 'FAIL'} seg${i} @${(from / FPS).toFixed(1)}s ${dur.toFixed(2)}s (need ${need.toFixed(1)}) ${c.text.replace('\n', ' / ')}`,
      );
    });
  });
  return fails;
}

const only = process.argv.slice(2);
let fails = 0;
for (const film of FILMS.filter((f) => !only.length || only.includes(f.id))) {
  fails += check(film.id, film.segments());
  if (film.postCredits) fails += check(`${film.id} post-credits`, film.postCredits.segments());
}
console.log(
  fails
    ? `\n${fails} problem(s): captions too short or long loading states`
    : '\nall captions readable, no long loading states',
);
process.exit(fails ? 1 : 0);
