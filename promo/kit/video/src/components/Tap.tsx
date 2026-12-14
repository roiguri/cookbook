import React from 'react';
import { Easing, interpolate } from 'remotion';
import { EASE_OUT } from '../theme';

// Tap indicator (STYLE §5): 20 frames, press peak at f9. `short` = 10-frame cycle for repeated taps.
export const Tap: React.FC<{
  f: number;
  x: number;
  y: number;
  border: string;
  fill: string;
  short?: boolean;
}> = ({ f, x, y, border, fill, short }) => {
  const total = short ? 12 : 20;
  if (f < 0 || f > (short ? 22 : 23)) return null;
  const e = Easing.bezier(...EASE_OUT);
  let scale: number;
  let opacity: number;
  if (short) {
    scale = interpolate(f, [0, 3, 6, 10], [0.9, 0.82, 1, 1], { extrapolateRight: 'clamp' });
    opacity = interpolate(f, [0, 2, 8, total], [0, 1, 1, 0], { extrapolateRight: 'clamp' });
  } else {
    scale = interpolate(f, [0, 5, 9, 14], [0.4, 1, 0.82, 1], {
      extrapolateRight: 'clamp',
      easing: e,
    });
    opacity = interpolate(f, [0, 5, 14, 20], [0, 1, 1, 0], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
  }
  const rf = f - (short ? 3 : 9);
  const ripple =
    rf >= 0 && rf <= 14
      ? { s: interpolate(rf, [0, 14], [1, 1.9]), o: interpolate(rf, [0, 14], [0.6, 0]) }
      : null;
  const size = 88;
  const base: React.CSSProperties = {
    position: 'absolute',
    left: x - size / 2,
    top: y - size / 2,
    width: size,
    height: size,
    borderRadius: '50%',
    pointerEvents: 'none',
  };
  return (
    <>
      {ripple && (
        <div
          style={{
            ...base,
            border: `6px solid ${border}`,
            transform: `scale(${ripple.s})`,
            opacity: ripple.o,
            boxSizing: 'border-box',
          }}
        />
      )}
      <div
        style={{
          ...base,
          background: fill,
          border: `6px solid ${border}`,
          boxSizing: 'border-box',
          boxShadow: '0 0 0 3px rgba(255,255,255,0.9), 0 6px 18px rgba(31,29,24,0.25)',
          transform: `scale(${scale})`,
          opacity,
        }}
      />
    </>
  );
};
