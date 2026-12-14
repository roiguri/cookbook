import React from 'react';
import {
  AbsoluteFill,
  Easing,
  Img,
  interpolate,
  Sequence,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { C, EASE_OUT } from '../theme';
import { CaptionView } from './Caption';
import { Wordmark } from './Wordmark';

// Video A opening (STYLE §6): four polaroids, then the spoon + wordmark + title caption. 120 frames.
export const MontageIntro: React.FC<{ photos: string[]; title: string; emph?: string }> = ({
  photos,
  title,
  emph,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const rot = [-4, 3, -2, 4];
  const off = [
    [-30, -20],
    [40, 10],
    [-20, 30],
    [30, -10],
  ];
  const cardsOut = interpolate(frame, [64, 80], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const reveal = interpolate(frame, [72, 90], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.bezier(...EASE_OUT),
  });
  const endOut = interpolate(frame, [100, 112], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  return (
    <AbsoluteFill>
      {photos.map((p, i) => {
        const s = spring({ frame: frame - i * 16, fps, config: { damping: 15, stiffness: 110 } });
        const kb = interpolate(frame - i * 16, [0, 40], [1, 1.08], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              left: 540 - 402 + off[i][0],
              top: 780 - 431 + off[i][1],
              width: 804,
              padding: '22px 22px 80px',
              background: C.surface1,
              borderRadius: 6,
              boxShadow: '0 30px 60px -20px rgba(31,29,24,0.4)',
              transform: `translateY(${(1 - s) * 900}px) rotate(${rot[i]}deg) scale(${1 - 0.08 * cardsOut})`,
              opacity: (frame >= i * 16 ? 1 : 0) * (1 - cardsOut),
            }}
          >
            <div style={{ width: 760, height: 760, overflow: 'hidden' }}>
              <Img
                src={staticFile(p)}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  transform: `scale(${kb})`,
                }}
              />
            </div>
          </div>
        );
      })}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 560,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          opacity: (frame >= 72 ? 1 : 0) * (1 - endOut),
          transform: `scale(${1 - 0.1 * endOut})`,
        }}
      >
        <Img
          src={staticFile('spoon.png')}
          style={{
            width: 150,
            height: 150,
            opacity: reveal,
            transform: `translateY(${(1 - reveal) * 20}px)`,
          }}
        />
        <div
          style={{
            marginTop: 50,
            clipPath: `inset(0 ${(1 - reveal) * 100}% 0 0)`,
            transform: `translateY(${(1 - reveal) * 20}px)`,
          }}
        >
          <Wordmark size={104} />
        </div>
      </div>
      <Sequence from={84} durationInFrames={36}>
        <div style={{ opacity: 1 - endOut }}>
          <CaptionView
            text={title}
            emph={emph}
            durationInFrames={1000}
            accentName="green"
            title
            top={1060}
            height={260}
          />
        </div>
      </Sequence>
    </AbsoluteFill>
  );
};

// Photo opening: one image, full bleed, slow pan; caption in the dark style.
export const PhotoIntro: React.FC<{
  durationInFrames: number;
  image: string;
  caption: string;
  emph?: string;
}> = ({ durationInFrames, image, caption, emph }) => {
  const frame = useCurrentFrame();
  const pan = interpolate(frame, [0, durationInFrames], [40, -40]);
  const sc = interpolate(frame, [0, durationInFrames], [1.12, 1.02]);
  const out = interpolate(frame, [durationInFrames - 20, durationInFrames], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  return (
    <AbsoluteFill style={{ opacity: 1 - out }}>
      <Img
        src={staticFile(image)}
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          transform: `translateX(${pan}px) scale(${sc})`,
        }}
      />
      <AbsoluteFill
        style={{
          background: 'linear-gradient(180deg, rgba(31,29,24,0.62) 0, rgba(31,29,24,0) 620px)',
        }}
      />
      <Sequence from={10} durationInFrames={durationInFrames - 10}>
        <CaptionView
          text={caption}
          emph={emph}
          durationInFrames={durationInFrames - 10}
          accentName="red"
          dark
        />
      </Sequence>
    </AbsoluteFill>
  );
};
