import { CLIPS, RECIPES } from './clips.generated';
import { Segment } from './types';

// Time (clip seconds) of a mark or tap event by label.
export const at = (clip: string, label: string, plus = 0) => {
  const e = CLIPS[clip]?.events.find((x) => x.label === label);
  if (!e) throw new Error(`no event ${label} in ${clip}`);
  return e.t + plus;
};
// Same, but only events of one type (when a tap and a mark share a label).
export const atType = (clip: string, type: string, label: string, plus = 0) => {
  const e = CLIPS[clip]?.events.find((x) => x.type === type && x.label === label);
  if (!e) throw new Error(`no ${type} ${label} in ${clip}`);
  return e.t + plus;
};
export const end = (clip: string, minus = 0) => CLIPS[clip].durationSec - minus;
export const pos = (clip: string, label: string) => {
  const e = CLIPS[clip].events.find((x) => x.label === label) as { x: number; y: number };
  return { x: e.x, y: e.y };
};
// Caption offset (segment seconds) for an event inside a segment.
export const rel = (seg: { from: number; speed?: number }, t: number) =>
  (t - seg.from) / (seg.speed ?? 1);

// A recipe's primary photo (copied into the render public dir by `film sync`).
export const photo = (name: string) => {
  const p = RECIPES[name];
  if (!p) throw new Error(`no photo for recipe ${name} (run: film sync)`);
  return p;
};

// Loading spinners the recorder saw in a clip: [start, end] in clip seconds.
export const busySpans = (clip: string): [number, number][] =>
  (CLIPS[clip]?.events || []).filter((e) => e.type === 'busy').map((e) => [e.t, e.until as number]);

// The first moment at or after `t` when the app shows no loading spinner — cut on this instead of a
// fixed offset after a navigation, so a slow load never shows up in the film.
export const ready = (clip: string, t: number, settle = 0.15) => {
  let at = t;
  for (const [a, b] of busySpans(clip)) if (at >= a - 0.05 && at < b) at = b + settle;
  return at;
};
