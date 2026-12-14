import React from 'react';
import { Sequence } from 'remotion';
import { linearTiming, TransitionSeries } from '@remotion/transitions';
import { fade } from '@remotion/transitions/fade';
import { Accent, FPS } from '../theme';
import { Segment } from '../types';
import { CaptionView } from './Caption';
import { Phone } from './Phone';
import { Screen, segFrames } from './Screen';

export const XF = 5; // short cross-dissolve between screen segments (frames)

export function sectionLayout(segs: Segment[]) {
  const starts: number[] = [];
  let t = 0;
  segs.forEach((s, i) => {
    starts.push(t);
    t += segFrames(s) - (i < segs.length - 1 && !segs[i + 1].cut ? XF : 0);
  });
  return { starts, total: t };
}

// The phone with its screen segments (8f dissolves) and the caption track on top.
export const PhoneSection: React.FC<{
  segs: Segment[];
  accentName: Accent;
  exit?: boolean;
  glow?: boolean;
  captionsDark?: boolean;
}> = ({ segs, accentName, exit = true, glow, captionsDark }) => {
  const { starts, total } = sectionLayout(segs);
  const caps: { from: number; dur: number; text: string; emph?: string }[] = [];
  segs.forEach((s, i) => {
    const list = s.captions || [];
    list.forEach((c, j) => {
      const from = starts[i] + Math.round(c.at * FPS);
      const next = j + 1 < list.length ? starts[i] + Math.round(list[j + 1].at * FPS) : null;
      const segEnd = (k: number) =>
        starts[k] + segFrames(segs[k]) - (k < segs.length - 1 && !segs[k + 1].cut ? XF : 0);
      const end = c.span
        ? segEnd(i + c.span)
        : c.dur !== undefined
          ? from + Math.round(c.dur * FPS)
          : (next ?? starts[i] + segFrames(s) - (i < segs.length - 1 && !segs[i + 1].cut ? XF : 0));
      caps.push({ from, dur: Math.max(1, end - from), text: c.text, emph: c.emph });
    });
  });
  return (
    <>
      <Phone durationInFrames={total} exit={exit} glow={glow}>
        <TransitionSeries>
          {segs.map((s, i) => (
            <React.Fragment key={i}>
              <TransitionSeries.Sequence durationInFrames={segFrames(s)}>
                <Screen seg={s} accentName={accentName} />
              </TransitionSeries.Sequence>
              {i < segs.length - 1 && !segs[i + 1].cut && (
                <TransitionSeries.Transition
                  presentation={fade()}
                  timing={linearTiming({ durationInFrames: XF })}
                />
              )}
            </React.Fragment>
          ))}
        </TransitionSeries>
      </Phone>
      {caps.map((c, i) => (
        <Sequence key={i} from={c.from} durationInFrames={c.dur}>
          <CaptionView
            text={c.text}
            emph={c.emph}
            durationInFrames={c.dur}
            accentName={accentName}
            dark={captionsDark}
          />
        </Sequence>
      ))}
    </>
  );
};
