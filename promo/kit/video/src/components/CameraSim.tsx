import React from 'react';
import { Easing, Img, interpolate, staticFile } from 'remotion';
import { FONT } from '../fonts';
import { SCREEN } from '../theme';
import { Tap } from './Tap';

// A generic phone camera taking a photo of the note (the app hands off to the native camera here).
// `f` = frames since the camera opened, `len` = frames until it closes. Drawn in screen pixels.
export const CameraSim: React.FC<{
  f: number;
  len: number;
  image: string;
  tapBorder: string;
  tapFill: string;
}> = ({ f, len, image, tapBorder, tapFill }) => {
  if (f < 0 || f > len) return null;
  const W = SCREEN.w;
  const H = SCREEN.h;
  const open = interpolate(f, [0, 9], [0, 1], {
    extrapolateRight: 'clamp',
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });
  const close = interpolate(f, [len - 7, len], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const press = len - 26; // shutter tap
  const flash = interpolate(f, [press + 3, press + 5, press + 12], [0, 0.9, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const shot = f >= press + 5;
  const inner = f >= press && f < press + 6 ? 0.84 : 1;
  const focus = interpolate(f, [10, 22], [1.25, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const focusO = interpolate(f, [10, 14, press - 4, press], [0, 1, 1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const drift = interpolate(f, [0, len], [1.08, 1.0]);
  const vfTop = 150;
  const vfH = Math.round((W * 4) / 3);
  const shutterY = vfTop + vfH + 190;
  const label = (t: string, on?: boolean) => (
    <span style={{ color: on ? '#ffd60a' : 'rgba(255,255,255,0.75)', fontWeight: on ? 700 : 500 }}>
      {t}
    </span>
  );
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        background: '#000',
        transform: `translateY(${(1 - open) * H * 0.25}px)`,
        opacity: Math.min(open * 1.4, 1) * (1 - close),
        overflow: 'hidden',
      }}
    >
      {/* top bar */}
      <div
        style={{
          position: 'absolute',
          top: 54,
          left: 40,
          right: 40,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <svg
          width="34"
          height="34"
          viewBox="0 0 24 24"
          fill="none"
          stroke="white"
          strokeWidth="1.8"
          opacity="0.85"
        >
          <path d="M13 2 4 14h7l-1 8 9-12h-7z" />
          <path d="M3 3l18 18" />
        </svg>
        <div
          style={{
            width: 34,
            height: 34,
            borderRadius: '50%',
            border: '2px solid rgba(255,255,255,0.85)',
          }}
        />
      </div>
      {/* viewfinder */}
      <div
        style={{
          position: 'absolute',
          top: vfTop,
          left: 0,
          width: W,
          height: vfH,
          overflow: 'hidden',
        }}
      >
        <Img
          src={staticFile(image)}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            transform: `scale(${drift})`,
          }}
        />
        {[1, 2].map((i) => (
          <React.Fragment key={i}>
            <div
              style={{
                position: 'absolute',
                left: (W * i) / 3,
                top: 0,
                bottom: 0,
                width: 1,
                background: 'rgba(255,255,255,0.35)',
              }}
            />
            <div
              style={{
                position: 'absolute',
                top: (vfH * i) / 3,
                left: 0,
                right: 0,
                height: 1,
                background: 'rgba(255,255,255,0.35)',
              }}
            />
          </React.Fragment>
        ))}
        <div
          style={{
            position: 'absolute',
            left: W / 2 - 70,
            top: vfH / 2 - 70,
            width: 140,
            height: 140,
            border: '3px solid #ffd60a',
            borderRadius: 6,
            transform: `scale(${focus})`,
            opacity: focusO,
          }}
        />
      </div>
      {/* modes */}
      <div
        dir="rtl"
        style={{
          position: 'absolute',
          top: vfTop + vfH + 52,
          left: 0,
          right: 0,
          display: 'flex',
          justifyContent: 'center',
          gap: 44,
          fontFamily: FONT.he,
          fontSize: 28,
          letterSpacing: '0.02em',
        }}
      >
        {label('וידאו')}
        {label('תמונה', true)}
        {label('דיוקן')}
      </div>
      {/* shutter row */}
      <div
        style={{
          position: 'absolute',
          top: shutterY - 64,
          left: 0,
          right: 0,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '0 70px',
        }}
      >
        <div
          style={{
            width: 76,
            height: 76,
            borderRadius: 14,
            overflow: 'hidden',
            background: '#222',
            border: '2px solid rgba(255,255,255,0.6)',
          }}
        >
          {shot && (
            <Img
              src={staticFile(image)}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          )}
        </div>
        <div
          style={{
            width: 128,
            height: 128,
            borderRadius: '50%',
            border: '7px solid #fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              width: 100,
              height: 100,
              borderRadius: '50%',
              background: '#fff',
              transform: `scale(${inner})`,
            }}
          />
        </div>
        <div
          style={{
            width: 76,
            height: 76,
            borderRadius: '50%',
            background: 'rgba(255,255,255,0.18)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <svg
            width="38"
            height="38"
            viewBox="0 0 24 24"
            fill="none"
            stroke="white"
            strokeWidth="1.8"
          >
            <path d="M4 9a8 8 0 0 1 14-3l2 2M20 15a8 8 0 0 1-14 3l-2-2" />
            <path d="M20 4v4h-4M4 20v-4h4" />
          </svg>
        </div>
      </div>
      <Tap f={f - (press - 9)} x={W / 2} y={shutterY} border={tapBorder} fill={tapFill} />
      {flash > 0 && (
        <div style={{ position: 'absolute', inset: 0, background: '#fff', opacity: flash }} />
      )}
    </div>
  );
};
