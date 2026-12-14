import React from 'react';
import { AbsoluteFill, Audio, interpolate, Sequence, staticFile } from 'remotion';
import { Background } from './components/Background';
import { MontageIntro, PhotoIntro } from './components/Intros';
import { EndCard, PostCredits } from './components/Outros';
import { PhoneSection, sectionLayout } from './components/PhoneSection';
import './fonts';
import { FILMS } from './films';
import { FilmDef } from './types';

const INTRO = 120; // frames
const OVERLAP = 14; // the phone enters while the intro leaves
const END = 120;
const POST_PHONE_FROM = 60;
const POST_TAIL = 85;

export function filmLength(film: FilmDef) {
  const phone = sectionLayout(film.segments()).total;
  const post = film.postCredits
    ? POST_PHONE_FROM + sectionLayout(film.postCredits.segments()).total + POST_TAIL
    : 0;
  return { phone, post, total: INTRO - OVERLAP + phone + END + post };
}

const Music: React.FC<{ src: string; until: number }> = ({ src, until }) => (
  <Audio
    src={staticFile(src)}
    volume={(f) =>
      interpolate(f, [0, 20, until - 45, until], [0, 0.28, 0.28, 0], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      })
    }
    endAt={until}
  />
);

// Intro → phone section (captions, taps) → end card → optional post-credits, with a music bed that
// fades out before the post-credits.
// Props must be JSON (Remotion serializes them), so the composition gets the film's id, not its definition.
export const Film: React.FC<{ id: string }> = ({ id }) => {
  const film = FILMS.find((f) => f.id === id)!;
  const segs = film.segments();
  const { phone, post } = filmLength(film);
  const endFrom = INTRO - OVERLAP + phone;
  const accent = film.accent;
  return (
    <AbsoluteFill>
      <Sequence durationInFrames={endFrom + END}>
        <Background accent={accent} />
      </Sequence>
      <Sequence durationInFrames={INTRO}>
        {film.intro.kind === 'montage' ? (
          <MontageIntro
            photos={film.intro.photos}
            title={film.intro.title}
            emph={film.intro.emph}
          />
        ) : (
          <PhotoIntro
            durationInFrames={INTRO}
            image={film.intro.image}
            caption={film.intro.caption}
            emph={film.intro.emph}
          />
        )}
      </Sequence>
      <Sequence from={INTRO - OVERLAP} durationInFrames={phone}>
        <PhoneSection segs={segs} accentName={accent} />
      </Sequence>
      <Sequence from={endFrom} durationInFrames={END}>
        {!film.end.background && <Background accent={accent} fullGingham />}
        <EndCard line={film.end.line} background={film.end.background} />
      </Sequence>
      {film.postCredits && (
        <Sequence from={endFrom + END} durationInFrames={post}>
          <PostCredits
            segs={film.postCredits.segments()}
            phoneFrom={POST_PHONE_FROM}
            tease={film.postCredits.tease}
            final={film.postCredits.final}
          />
        </Sequence>
      )}
      <Music src={film.music ?? 'assets/music.mp3'} until={endFrom + END} />
    </AbsoluteFill>
  );
};
