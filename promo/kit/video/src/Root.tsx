import React from 'react';
import { Composition } from 'remotion';
import { Film, filmLength } from './Film';
import { FILMS } from './films';
import { FPS, H, W } from './theme';

// A film whose clips aren't recorded yet can't resolve its timeline; keep the others usable.
const length = (f: (typeof FILMS)[number]) => {
  try {
    return filmLength(f).total;
  } catch {
    return 30;
  }
};

export const Root: React.FC = () => (
  <>
    {FILMS.map((film) => (
      <Composition
        key={film.id}
        id={film.id}
        component={Film}
        defaultProps={{ id: film.id }}
        durationInFrames={length(film)}
        fps={FPS}
        width={W}
        height={H}
      />
    ))}
  </>
);
