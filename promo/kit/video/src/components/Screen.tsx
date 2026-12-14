import React from 'react';
import { Easing, Freeze, interpolate, OffthreadVideo, staticFile, useCurrentFrame } from 'remotion';
import { CLIPS } from '../clips.generated';
import { Accent, accent, CSS, FPS, K, SCREEN } from '../theme';
import { Segment, Zoom } from '../types';
import { Tap } from './Tap';
import { CameraSim } from './CameraSim';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

type Resolved = {
  start: number;
  x: number;
  y: number;
  s: number;
  inEnd: number;
  outStart: number;
  outEnd: number;
  cy: number;
};

// Frames are relative to the segment (video time).
export function resolveZooms(seg: Segment): Resolved[] {
  const meta = CLIPS[seg.clip];
  const speed = seg.speed ?? 1;
  const len = Math.round(((seg.to - seg.from) / speed) * FPS);
  return (seg.zooms || []).map((z: Zoom) => {
    let t = z.t ?? 0;
    let x = z.x ?? CSS.w / 2;
    let y = z.y ?? CSS.h / 2;
    if (z.tap) {
      const ev = meta.events.find((e) => e.type === 'tap' && e.label === z.tap);
      if (!ev) throw new Error(`no tap ${z.tap} in ${seg.clip}`);
      t = ev.t - (z.lead ?? 0.4);
      x = z.x ?? ev.x!;
      y = z.y ?? ev.y!;
    }
    const s = z.s ?? 1.6;
    if (z.instant)
      return {
        start: -100,
        x,
        y,
        s,
        inEnd: -99,
        outStart: len + 100,
        outEnd: len + 101,
        cy: z.cy ?? 0.42,
      };
    const start = Math.round(((t - seg.from) / speed) * FPS);
    const inEnd = start + 18;
    const outStart = inEnd + Math.round((z.hold ?? 1.2) * FPS);
    return { start, x, y, s, inEnd, outStart, outEnd: outStart + 14, cy: z.cy ?? 0.42 };
  });
}

export function zoomAt(frame: number, zs: Resolved[]) {
  for (const z of zs) {
    if (frame < z.start || frame > z.outEnd) continue;
    const k =
      frame < z.inEnd
        ? interpolate(frame, [z.start, z.inEnd], [0, 1], { easing: Easing.bezier(0.16, 1, 0.3, 1) })
        : frame < z.outStart
          ? 1
          : interpolate(frame, [z.outStart, z.outEnd], [1, 0], {
              easing: Easing.bezier(0.2, 0.65, 0.2, 1),
            });
    const px = z.x * K;
    const py = z.y * K;
    const tx = clamp(SCREEN.w / 2 - px * z.s, SCREEN.w - SCREEN.w * z.s, 0);
    const ty = clamp(SCREEN.h * z.cy - py * z.s, SCREEN.h - SCREEN.h * z.s, 0);
    return { tx: tx * k, ty: ty * k, S: 1 + (z.s - 1) * k };
  }
  return { tx: 0, ty: 0, S: 1 };
}

export const playFrames = (seg: Segment) =>
  Math.round(((seg.to - seg.from) / (seg.speed ?? 1)) * FPS);
// A soft outline around one element (no zoom): fades in, then pulses gently.
const Highlight: React.FC<{ seg: Segment; frame: number; color: string }> = ({
  seg,
  frame,
  color,
}) => {
  const ev = CLIPS[seg.clip].events.find((e) => e.label === seg.highlight!.mark);
  if (!ev?.box) return null;
  const f = frame - Math.round(seg.highlight!.at * FPS);
  if (f < 0) return null;
  const o = interpolate(f, [0, 10], [0, 1], { extrapolateRight: 'clamp' });
  const pulse = 1 + 0.025 * Math.sin((f / FPS) * Math.PI * 2 * 0.8);
  const pad = 6;
  const { x, y, width, height } = ev.box;
  return (
    <div
      style={{
        position: 'absolute',
        left: (x - pad) * K,
        top: (y - pad) * K,
        width: (width + pad * 2) * K,
        height: (height + pad * 2) * K,
        borderRadius: 28,
        border: `6px solid ${color}`,
        boxShadow: `0 0 0 4px rgba(255,255,255,0.85), 0 0 36px ${color}`,
        opacity: o,
        transform: `scale(${pulse})`,
        pointerEvents: 'none',
      }}
    />
  );
};

export const segFrames = (seg: Segment) => playFrames(seg) + Math.round((seg.hold ?? 0) * FPS);

export const Screen: React.FC<{ seg: Segment; accentName: Accent }> = ({ seg, accentName }) => {
  const frame = useCurrentFrame();
  const meta = CLIPS[seg.clip];
  const speed = seg.speed ?? 1;
  const zs = resolveZooms(seg);
  const { tx, ty, S } = zoomAt(frame, zs);
  const a = accent(accentName);
  const taps = meta.events.filter(
    (e) =>
      e.type === 'tap' &&
      e.t >= seg.from &&
      e.t <= seg.to &&
      (seg.taps === undefined ||
        seg.taps === true ||
        (Array.isArray(seg.taps) && seg.taps.includes(e.label || ''))),
  );
  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: SCREEN.w,
          height: SCREEN.h,
          transformOrigin: '0 0',
          transform: `translate(${tx}px, ${ty}px) scale(${S})`,
        }}
      >
        {frame >= playFrames(seg) ? (
          <Freeze frame={playFrames(seg) - 1}>
            <OffthreadVideo
              src={staticFile(`clips/${seg.clip}.mp4`)}
              startFrom={Math.round(seg.from * FPS)}
              playbackRate={speed}
              muted
              style={{ width: SCREEN.w, height: SCREEN.h, objectFit: 'cover' }}
            />
          </Freeze>
        ) : (
          <OffthreadVideo
            src={staticFile(`clips/${seg.clip}.mp4`)}
            startFrom={Math.round(seg.from * FPS)}
            playbackRate={speed}
            muted
            style={{ width: SCREEN.w, height: SCREEN.h, objectFit: 'cover' }}
          />
        )}
      </div>
      {seg.camera &&
        (() => {
          const ev = (l: string) => meta.events.find((e) => e.label === l)!.t;
          const f0 = Math.round(((ev(seg.camera.from) - seg.from) / speed) * FPS);
          const f1 = Math.round(((ev(seg.camera.to) - seg.from) / speed) * FPS);
          return (
            <CameraSim
              f={frame - f0}
              len={f1 - f0}
              image={seg.camera.image}
              tapBorder={a.tapBorder}
              tapFill={a.tapFill}
            />
          );
        })()}
      {seg.highlight && <Highlight seg={seg} frame={frame} color={a.tapBorder} />}
      {seg.taps !== false &&
        taps.map((e, i) => {
          const tf = Math.round(((e.t - seg.from) / speed) * FPS);
          const short = seg.shortTaps?.includes(e.label || '');
          const f = frame - (tf - (short ? 3 : 9));
          return (
            <Tap
              key={i}
              f={f}
              x={tx + e.x! * K * S}
              y={ty + e.y! * K * S}
              border={a.tapBorder}
              fill={a.tapFill}
              short={short}
            />
          );
        })}
    </div>
  );
};
