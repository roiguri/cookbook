export type ClipEvent = {
  type: string;
  label?: string;
  t: number;
  x?: number;
  y?: number;
  box?: { x: number; y: number; width: number; height: number };
  [extra: string]: unknown; // scroll distance, typed text, navigation path…
};
export type ClipMeta = { name: string; durationSec: number; events: ClipEvent[] };

// A punch-in. `tap` resolves the target and time from a tap event label in the clip; otherwise
// give t (clip seconds) and x, y (CSS px). `instant` holds the zoom for the whole segment.
export type Zoom = {
  tap?: string;
  t?: number;
  x?: number;
  y?: number;
  s?: number;
  hold?: number; // seconds at full zoom after the zoom-in completes
  lead?: number; // seconds before the tap to start zooming (default 0.4)
  cy?: number; // where the target lands vertically, as a fraction of the screen (default 0.42)
  instant?: boolean;
};

export type Caption = { at: number; text: string; emph?: string; dur?: number; span?: number }; // span: also cover the next N segments

export type Segment = {
  clip: string;
  from: number; // clip seconds
  to: number;
  speed?: number;
  zooms?: Zoom[];
  taps?: boolean | string[]; // show tap indicators: all (true), none (false), or only these labels
  shortTaps?: string[]; // labels drawn with the short 10-frame cycle
  captions?: Caption[]; // `at` = seconds into this segment (video time)
  hold?: number; // seconds to freeze the last frame after the clip part ends
  cut?: boolean; // hard cut (no dissolve) into this segment, for continuous parts of one clip
  highlight?: { mark: string; at: number };
  camera?: { from: string; to: string; image: string }; // simulate the phone camera between two marks, photographing `image` // outline the element whose box a mark recorded, from `at` s into the segment
};

// One film: what the composition needs besides the phone segments.
export type FilmDef = {
  id: string; // composition id, same as the films/<id> folder
  accent: 'green' | 'red';
  intro:
    | { kind: 'montage'; photos: string[]; title: string; emph?: string } // polaroids of recipe photos, then the wordmark
    | { kind: 'photo'; image: string; caption: string; emph?: string }; // one full-bleed photo with a caption
  segments: () => Segment[];
  end: { line: string; background?: string }; // background: an image behind a dark end card
  postCredits?: { tease: string; segments: () => Segment[]; final: string };
  music?: string; // file in the render public dir, default assets/music.mp3
};
