import React from 'react';
import {
  AbsoluteFill,
  Img,
  interpolate,
  Sequence,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { FONT } from '../fonts';
import { C, FPS } from '../theme';
import { Segment } from '../types';
import { CaptionView } from './Caption';
import { PhoneSection, sectionLayout } from './PhoneSection';
import { Wordmark } from './Wordmark';

// The site address comes from promo/.env (REMOTION_SITE_URL) so the hostname stays out of git.
export const SITE_URL = process.env.REMOTION_SITE_URL || '';

const useStagger = (i: number) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({
    frame: frame - 8 - i * 6,
    fps,
    config: { damping: 16, stiffness: 140, mass: 0.8 },
  });
  return { transform: `translateY(${(1 - s) * 28}px)`, opacity: Math.min(1, Math.max(0, s * 1.6)) };
};

const EndBody: React.FC<{ dark?: boolean; line: string; lineEmph?: string }> = ({ dark, line }) => {
  const a = useStagger(0);
  const b = useStagger(1);
  const c = useStagger(2);
  const d = useStagger(3);
  return (
    <AbsoluteFill style={{ alignItems: 'center' }}>
      <Img
        src={staticFile('spoon.png')}
        style={{ position: 'absolute', top: 425, width: 190, height: 190, ...a }}
      />
      <div style={{ position: 'absolute', top: 730, ...b }}>
        <Wordmark size={104} dark={dark} />
      </div>
      <div
        style={{
          position: 'absolute',
          top: 900,
          width: 120,
          height: 2,
          background: dark ? 'rgba(250,246,236,0.35)' : 'rgba(31,29,24,0.18)',
          ...b,
        }}
      />
      {SITE_URL && (
        <div
          style={{
            position: 'absolute',
            top: 960,
            height: 104,
            padding: '0 56px',
            borderRadius: 9999,
            background: dark ? C.surface0 : C.primaryDark,
            color: dark ? C.ink : '#fff',
            fontFamily: FONT.ui,
            fontWeight: 500,
            fontSize: 50,
            letterSpacing: '0.01em',
            display: 'flex',
            alignItems: 'center',
            ...c,
          }}
        >
          {SITE_URL}
        </div>
      )}
      <div
        dir="rtl"
        style={{
          position: 'absolute',
          top: 1120,
          fontFamily: FONT.he,
          fontWeight: 600,
          fontSize: 64,
          color: dark ? C.surface0 : C.ink2,
          unicodeBidi: 'plaintext',
          ...d,
        }}
      >
        {line}
      </div>
    </AbsoluteFill>
  );
};

export const EndCard: React.FC<{ line: string; background?: string }> = ({ line, background }) => {
  const frame = useCurrentFrame();
  if (!background) return <EndBody line={line} />;
  const fadeIn = interpolate(frame, [0, 12], [0, 1], { extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ opacity: fadeIn }}>
      <Img
        src={staticFile(background)}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          filter: 'blur(24px)',
          transform: 'scale(1.15)',
        }}
      />
      <AbsoluteFill style={{ background: 'rgba(31,29,24,0.55)' }} />
      <EndBody dark line={line} />
    </AbsoluteFill>
  );
};

// Marvel-style post-credits: black → "רגע… יש עוד משהו" → a peek at the hidden games corner → 🤫.
export const PostCredits: React.FC<{
  segs: Segment[];
  phoneFrom: number;
  tease: string;
  final: string;
}> = ({ segs, phoneFrom, tease, final }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { total } = sectionLayout(segs);
  const end = phoneFrom + total;
  const teaseIn = interpolate(frame, [12, 22, 52, 60], [0, 1, 1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const shh = spring({ frame: frame - end - 4, fps, config: { damping: 12, stiffness: 160 } });
  return (
    <AbsoluteFill style={{ background: C.black }}>
      <div
        dir="rtl"
        style={{
          position: 'absolute',
          top: 900,
          width: '100%',
          textAlign: 'center',
          fontFamily: FONT.heDisplay,
          fontWeight: 700,
          fontSize: 84,
          color: C.neutral,
          opacity: teaseIn,
        }}
      >
        {tease}
      </div>
      <Sequence from={phoneFrom} durationInFrames={total}>
        <PhoneSection segs={segs} accentName="green" glow captionsDark />
      </Sequence>
      {frame >= end && (
        <div
          style={{
            position: 'absolute',
            top: 840,
            width: '100%',
            textAlign: 'center',
            fontSize: 190,
            color: C.neutral,
            transform: `scale(${0.6 + 0.4 * shh})`,
            opacity: Math.min(1, shh * 1.5),
          }}
        >
          {final}
        </div>
      )}
    </AbsoluteFill>
  );
};
