import React from 'react';
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { C, EASE, SCREEN } from '../theme';

// Device frame around the screen rect (STYLE §3). Enters with a spring; optional exit; slow idle drift.
export const Phone: React.FC<{
  children: React.ReactNode;
  durationInFrames: number;
  exit?: boolean;
  glow?: boolean;
}> = ({ children, durationInFrames, exit = true, glow }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({
    frame,
    fps,
    config: { damping: 18, stiffness: 120, mass: 0.9 },
    durationInFrames: 14,
  });
  const out = exit
    ? interpolate(frame, [durationInFrames - 10, durationInFrames], [0, 1], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
        easing: Easing.bezier(...EASE),
      })
    : 0;
  const drift = interpolate(frame, [0, durationInFrames], [1, 1.012]);
  const ty = (1 - enter) * 140 + out * 80;
  const scale = (0.94 + 0.06 * enter) * drift;
  const opacity = Math.min(1, enter * 1.4) * (1 - out);
  const bezel = 12;
  return (
    <div
      style={{
        position: 'absolute',
        left: SCREEN.x - bezel,
        top: SCREEN.y - bezel,
        width: SCREEN.w + bezel * 2,
        height: SCREEN.h + bezel * 2,
        borderRadius: 76,
        background: C.ink,
        boxShadow: glow
          ? '0 0 80px rgba(167,201,87,0.16), inset 0 0 0 1.5px rgba(255,255,255,0.14)'
          : '0 60px 120px -30px rgba(31,29,24,0.45), 0 20px 40px -12px rgba(31,29,24,0.25), 0 2px 4px rgba(31,29,24,0.12), inset 0 0 0 1.5px rgba(255,255,255,0.14)',
        transform: `translateY(${ty}px) scale(${scale})`,
        opacity,
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: bezel,
          top: bezel,
          width: SCREEN.w,
          height: SCREEN.h,
          borderRadius: 64,
          overflow: 'hidden',
          background: C.surface0,
        }}
      >
        {children}
      </div>
    </div>
  );
};
