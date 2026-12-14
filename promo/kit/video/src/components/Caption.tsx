import React from 'react';
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { FONT } from '../fonts';
import { Accent, accent, C, EASE_OUT } from '../theme';

// Hebrew caption in the top safe zone (STYLE §4). `text` lines split on \n; `emph` is one word or phrase.
export const CaptionView: React.FC<{
  text: string;
  emph?: string;
  durationInFrames: number;
  accentName: Accent;
  dark?: boolean;
  title?: boolean;
  top?: number;
  height?: number;
  size?: number;
}> = ({ text, emph, durationInFrames, accentName, dark, title, top = 250, height = 250, size }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const a = accent(accentName);
  const lines = text.split('\n');
  const exit = interpolate(frame, [durationInFrames - 8, durationInFrames], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.in(Easing.quad),
  });
  const bar = interpolate(frame, [8, 18], [0, 100], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.bezier(...EASE_OUT),
  });
  const fontSize = size ?? (title ? 92 : 78);
  const renderLine = (line: string) => {
    if (!emph || !line.includes(emph)) return line;
    const [pre, post] = line.split(emph);
    return (
      <>
        {pre}
        <span
          style={{
            color: dark ? C.primaryBright : a.emph,
            fontWeight: title ? 900 : 800,
            padding: '0 6px',
            backgroundImage: dark
              ? undefined
              : `linear-gradient(transparent 58%, ${a.bar} 58%, ${a.bar} 92%, transparent 92%)`,
            backgroundRepeat: 'no-repeat',
            backgroundPosition: 'right',
            backgroundSize: `${bar}% 100%`,
          }}
        >
          {emph}
        </span>
        {post}
      </>
    );
  };
  return (
    <div
      dir="rtl"
      lang="he"
      style={{
        position: 'absolute',
        left: 90,
        width: 900,
        top,
        height,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        alignItems: 'center',
        opacity: 1 - exit,
        transform: `translateY(${-16 * exit}px)`,
      }}
    >
      {lines.map((line, i) => {
        const s = spring({
          frame: frame - 4 * i,
          fps,
          config: { damping: 16, stiffness: 140, mass: 0.8 },
        });
        return (
          <div
            key={i}
            style={{
              fontFamily: title ? FONT.heDisplay : FONT.he,
              fontWeight: title ? 900 : 700,
              fontSize,
              lineHeight: 1.22,
              color: dark ? C.surface0 : C.ink,
              textShadow: dark ? '0 2px 14px rgba(0,0,0,0.5)' : undefined,
              textAlign: 'center',
              whiteSpace: 'nowrap',
              unicodeBidi: 'plaintext',
              transform: `translateY(${(1 - s) * 28}px)`,
              opacity: Math.min(1, Math.max(0, s * 1.6)),
            }}
          >
            {renderLine(line)}
          </div>
        );
      })}
    </div>
  );
};
