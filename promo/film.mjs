#!/usr/bin/env node
// Film kit runner. Every step has a time limit; long steps print progress.
//
//   node promo/film.mjs snapshot                 read-only snapshot of published recipes + demo seed
//   node promo/film.mjs serve                    start the app on the fake backend (port 5199) if not running
//   node promo/film.mjs dry <film> [scene...]    fast run, one screenshot per step → promo/.cache/dry/<film>/
//   node promo/film.mjs capture <film> [scene...] record scenes (all, in film.json order, or the named ones)
//   node promo/film.mjs sync                     prepare clips, photos and assets for the edit
//   node promo/film.mjs check [film...]          caption reading-time check
//   node promo/film.mjs render <film>            sync + check + render → promo/out/<film>/<film>.mp4 (+ web copy)
//   node promo/film.mjs all <film>               serve + capture + render
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { spawn, execFileSync } from 'node:child_process';
import {
  ASSETS,
  CACHE,
  DATA,
  FFMPEG,
  FILMS,
  OUT,
  PORT,
  PROMO,
  REPO,
  RENDER_PUBLIC,
  clipDir,
} from './kit/paths.mjs';

const MUSIC_URL = 'https://assets.mixkit.co/music/529/529.mp3'; // "Walking in the Park", Diego Nava (Mixkit free license)
const MIN = 60_000;

function run(cmd, args, { cwd = PROMO, env = {}, limit = 15 * MIN, label = cmd } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: 'inherit' });
    const timer = setTimeout(() => {
      console.error(`✗ ${label}: time limit (${Math.round(limit / MIN)} min) reached, stopping`);
      child.kill('SIGTERM');
      setTimeout(() => child.kill('SIGKILL'), 15_000);
    }, limit);
    child.on('exit', (code, signal) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`${label} failed (${signal || `exit ${code}`})`));
    });
  });
}

const portOpen = () =>
  new Promise((resolve) => {
    const s = net.connect(PORT, '127.0.0.1');
    s.on('connect', () => (s.destroy(), resolve(true)));
    s.on('error', () => resolve(false));
  });

async function serve() {
  if (!fs.existsSync(path.join(DATA, 'seed.json')))
    throw new Error('no snapshot yet — run: film snapshot');
  if (await portOpen()) return console.log(`app already running on :${PORT}`);
  fs.mkdirSync(CACHE, { recursive: true });
  const log = fs.openSync(path.join(CACHE, 'vite.log'), 'a');
  const child = spawn('npx', ['vite', '--config', 'promo/kit/backend/vite.config.mjs'], {
    cwd: REPO,
    detached: true,
    stdio: ['ignore', log, log],
  });
  child.unref();
  const t0 = Date.now();
  while (!(await portOpen())) {
    if (Date.now() - t0 > 60_000)
      throw new Error(`app did not start in 60 s — see ${path.join(CACHE, 'vite.log')}`);
    await new Promise((r) => setTimeout(r, 500));
  }
  console.log(`app running on :${PORT} (pid ${child.pid}, log .cache/vite.log)`);
}

function filmScenes(film, names) {
  const file = path.join(FILMS, film, 'film.json');
  if (!fs.existsSync(file)) throw new Error(`unknown film: ${film}`);
  const all = JSON.parse(fs.readFileSync(file, 'utf8')).scenes;
  return names.length ? all.filter((s) => names.includes(s)) : all;
}

async function scenes(film, names, dry) {
  await serve();
  for (const scene of filmScenes(film, names)) {
    console.log(
      `\n=== ${dry ? 'dry' : 'capture'} ${film}/${scene} ${new Date().toLocaleTimeString()}`,
    );
    await run('node', [path.join(FILMS, film, 'scenes', `${scene}.mjs`)], {
      env: dry ? { DRY: '1' } : {},
      limit: (dry ? 5 : 15) * MIN,
      label: `${film}/${scene}`,
    });
  }
}

// Clips (lighter 780 px copies — no zooms, so 2x is plenty), the clip registry, recipe photos and assets.
function sync() {
  const clips = {};
  for (const film of fs.readdirSync(FILMS)) {
    const dir = clipDir(film);
    if (!fs.existsSync(dir)) continue;
    const dst = path.join(RENDER_PUBLIC, 'clips', film);
    fs.mkdirSync(dst, { recursive: true });
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.mp4'))) {
      const scene = f.replace('.mp4', '');
      const src = path.join(dir, f);
      const out = path.join(dst, f);
      if (!fs.existsSync(out) || fs.statSync(out).mtimeMs < fs.statSync(src).mtimeMs) {
        execFileSync(FFMPEG, [
          '-y',
          '-loglevel',
          'error',
          '-i',
          src,
          '-vf',
          'scale=780:1688:flags=lanczos,format=yuv420p',
          '-c:v',
          'libx264',
          '-preset',
          'medium',
          '-crf',
          '15',
          '-g',
          '30',
          out,
        ]);
      }
      const meta = JSON.parse(fs.readFileSync(path.join(dir, `${scene}.json`), 'utf8'));
      clips[`${film}/${scene}`] = {
        name: `${film}/${scene}`,
        durationSec: meta.durationSec,
        events: meta.events,
      };
    }
  }
  // Primary photo of every snapshot recipe, by name.
  const recipes = JSON.parse(fs.readFileSync(path.join(DATA, 'recipes.json'), 'utf8'));
  const photos = {};
  fs.mkdirSync(path.join(RENDER_PUBLIC, 'recipes'), { recursive: true });
  for (const [id, r] of Object.entries(recipes)) {
    const img = (r.images || []).find((i) => i.isPrimary) || (r.images || [])[0];
    const src = img && path.join(DATA, 'storage', img.full);
    if (!src || !fs.existsSync(src)) continue;
    const rel = `recipes/${id}${path.extname(src).toLowerCase()}`;
    fs.copyFileSync(src, path.join(RENDER_PUBLIC, rel));
    photos[r.name] = rel;
  }
  // Private inputs and the logo.
  fs.mkdirSync(path.join(RENDER_PUBLIC, 'assets'), { recursive: true });
  if (!fs.existsSync(path.join(ASSETS, 'music.mp3'))) {
    console.log('downloading the music bed…');
    execFileSync('curl', [
      '-sfL',
      '--max-time',
      '120',
      '-o',
      path.join(ASSETS, 'music.mp3'),
      MUSIC_URL,
    ]);
  }
  for (const f of fs.readdirSync(ASSETS)) {
    if (fs.statSync(path.join(ASSETS, f)).isFile())
      fs.copyFileSync(path.join(ASSETS, f), path.join(RENDER_PUBLIC, 'assets', f));
  }
  fs.copyFileSync(
    path.join(REPO, 'public/img/icon/prod/wooden-spoon-512.png'),
    path.join(RENDER_PUBLIC, 'spoon.png'),
  );
  const ts = `// Generated by \`film sync\` — do not edit.\nimport { ClipMeta } from './types';\nexport const CLIPS: Record<string, ClipMeta> = ${JSON.stringify(clips)};\nexport const RECIPES: Record<string, string> = ${JSON.stringify(photos)};\n`;
  fs.writeFileSync(path.join(PROMO, 'kit/video/src/clips.generated.ts'), ts);
  console.log(
    `synced ${Object.keys(clips).length} clips, ${Object.keys(photos).length} recipe photos`,
  );
}

const check = (films) =>
  run('npx', ['tsx', 'kit/video/check.ts', ...films], { limit: 3 * MIN, label: 'check' });

async function render(film) {
  sync();
  await check([film]);
  const dir = path.join(OUT, film);
  const out = path.join(dir, `${film}.mp4`);
  await run('npx', ['remotion', 'render', film, out], { limit: 40 * MIN, label: `render ${film}` });
  // Web-sized copy and a poster, for artifact pages and quick sharing.
  fs.mkdirSync(path.join(dir, 'web'), { recursive: true });
  execFileSync(FFMPEG, [
    '-y',
    '-loglevel',
    'error',
    '-i',
    out,
    '-vf',
    'scale=720:1280:flags=lanczos,format=yuv420p',
    '-c:v',
    'libx264',
    '-preset',
    'slow',
    '-crf',
    '24',
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    '-movflags',
    '+faststart',
    path.join(dir, 'web', `${film}.mp4`),
  ]);
  execFileSync(FFMPEG, [
    '-y',
    '-loglevel',
    'error',
    '-ss',
    '3',
    '-i',
    out,
    '-frames:v',
    '1',
    '-vf',
    'scale=540:960',
    '-q:v',
    '4',
    path.join(dir, 'web', `${film}-poster.jpg`),
  ]);
  console.log(`\n✓ ${out}\n  web copy: ${path.join(dir, 'web')}`);
}

const [cmd, ...args] = process.argv.slice(2);
try {
  if (cmd === 'snapshot') {
    await run('node', ['kit/backend/snapshot.mjs'], { limit: 10 * MIN, label: 'snapshot' });
    await run('node', ['kit/backend/seed.mjs'], { limit: MIN, label: 'seed' });
  } else if (cmd === 'serve') await serve();
  else if (cmd === 'dry') await scenes(args[0], args.slice(1), true);
  else if (cmd === 'capture') await scenes(args[0], args.slice(1), false);
  else if (cmd === 'sync') sync();
  else if (cmd === 'check') await check(args);
  else if (cmd === 'render') await render(args[0]);
  else if (cmd === 'all') {
    await scenes(args[0], [], false);
    await render(args[0]);
  } else {
    console.log(
      fs
        .readFileSync(new URL(import.meta.url), 'utf8')
        .split('\n')
        .filter((l) => l.startsWith('//   '))
        .map((l) => l.slice(5))
        .join('\n'),
    );
    process.exit(cmd ? 1 : 0);
  }
} catch (e) {
  console.error(`\n✗ ${e.message}`);
  process.exit(1);
}
