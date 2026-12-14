import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { Accent, C } from '../theme';

const GRAIN =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='300' height='300'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")";

// Warm "family cookbook" backdrop (STYLE §1): gradient, two glows, masked gingham, paper grain, vignette.
export const Background: React.FC<{ accent: Accent; fullGingham?: boolean }> = ({
  accent,
  fullGingham,
}) => {
  const frame = useCurrentFrame();
  const g = accent === 'green' ? 'rgba(106,153,78,0.07)' : 'rgba(188,71,73,0.06)';
  const glowA = accent === 'green' ? 'rgba(167,201,87,0.28)' : 'rgba(212,119,121,0.22)';
  const glowB = accent === 'green' ? 'rgba(188,71,73,0.14)' : 'rgba(167,201,87,0.20)';
  const drift = ((frame % 360) / 360) * -120;
  return (
    <AbsoluteFill
      style={{
        background: `linear-gradient(180deg, ${C.surface0} 0%, ${C.surface2} 62%, ${C.neutral} 100%)`,
      }}
    >
      <AbsoluteFill
        style={{ background: `radial-gradient(900px 900px at 12% 8%, ${glowA}, transparent 70%)` }}
      />
      <AbsoluteFill
        style={{
          background: `radial-gradient(1000px 1000px at 92% 94%, ${glowB}, transparent 70%)`,
        }}
      />
      <AbsoluteFill
        style={{
          backgroundImage: `repeating-linear-gradient(0deg, ${g} 0 60px, transparent 60px 120px), repeating-linear-gradient(90deg, ${g} 0 60px, transparent 60px 120px)`,
          backgroundPosition: `0 ${drift}px`,
          opacity: fullGingham ? 1.3 : 1,
          WebkitMaskImage: fullGingham
            ? undefined
            : 'radial-gradient(ellipse 80% 60% at 50% 55%, transparent 0 38%, #000 100%)',
          maskImage: fullGingham
            ? undefined
            : 'radial-gradient(ellipse 80% 60% at 50% 55%, transparent 0 38%, #000 100%)',
        }}
      />
      <AbsoluteFill style={{ backgroundImage: GRAIN, opacity: 0.07, mixBlendMode: 'multiply' }} />
      <AbsoluteFill
        style={{
          background:
            'radial-gradient(ellipse at 50% 50%, transparent 55%, rgba(31,29,24,0.10) 100%)',
        }}
      />
    </AbsoluteFill>
  );
};
