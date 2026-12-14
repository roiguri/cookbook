# Film kit

Short 9:16 films about the app — Hebrew captions, no voiceover, a music bed — made from scripted
recordings of the real app. The app runs on an in-memory stand-in for Firebase, seeded with a read-only
snapshot of the **published** recipes, so recordings are repeatable and nothing is ever written to a real
project. Remotion turns the recordings into the finished film.

```bash
cd promo && npm install            # once (Remotion, tsx); the recorder uses the repo's Playwright
npm run film -- snapshot           # read-only snapshot of published recipes + demo seed (needs .env.production)
npm run film -- all my-library     # record every scene, check captions, render → promo/out/my-library/
```

All commands (each step has a time limit and stops instead of hanging):

| Command                   | What it does                                                                                  |
| ------------------------- | --------------------------------------------------------------------------------------------- |
| `snapshot`                | Published recipes and their photos from production (read-only) → `.data/`, plus the demo seed |
| `serve`                   | Starts the app on the fake backend on port 5199 (if not running)                              |
| `dry <film> [scene…]`     | Fast run, one screenshot per step → `.cache/dry/<film>/`                                      |
| `capture <film> [scene…]` | Records scenes at full phone resolution → `out/<film>/clips/`                                 |
| `sync`                    | Prepares clips, recipe photos and assets for the edit                                         |
| `check [film…]`           | Captions stay up long enough to read; no segment dwells on a loading state                    |
| `render <film>`           | sync + check + render → `out/<film>/<film>.mp4`, plus a web copy and poster                   |
| `all <film>`              | capture + render                                                                              |

Preview and tweak an edit with `npx remotion studio` (from `promo/`).

## Layout

| Path            |                                                                                             |
| --------------- | ------------------------------------------------------------------------------------------- |
| `kit/backend/`  | Fake Firebase (`mocks/`), the promo Vite config, snapshot and seed scripts, the demo avatar |
| `kit/recorder/` | `recorder.mjs` (capture engine) and `helpers.mjs` for scene scripts                         |
| `kit/video/`    | Remotion: the generic `Film` composition, components, caption check                         |
| `films/<film>/` | `film.json` (scene order), `scenes/*.mjs` (what to record), `timeline.ts` (the edit)        |

## Making a film

1. `films/<film>/scenes/<scene>.mjs` — one script per scene:
   `record(import.meta.url, async (r) => { … }, { startPath, from })`. Use `r.tap`, `r.type`,
   `r.scrollBy`, `r.scrollToEl`, `r.nav` (in-app navigation — a full reload during a take is refused),
   `r.mark('label')` for moments the edit cuts on, `r.shot()` for dry-run screenshots. `from: '<scene>'`
   continues from another scene's end state. Check with `dry` before recording.
2. `films/<film>/film.json` — the scene order.
3. `films/<film>/timeline.ts` — a `FilmDef`: intro (recipe-photo montage, or one photo), segments of
   the recorded scenes (cut on marks: `at(SCENE, 'label', ±seconds)`; after a navigation start with
   `ready(SCENE, …)`, which skips past any loading spinner the recorder saw), Hebrew captions, end card,
   optional post-credits. Add it to `kit/video/src/films.ts`.
4. `npm run film -- all <film>`, then watch it (or have Claude review the frames).

House rules for the edit: no zooming into the phone screen (it crops content); captions only, one
emphasised word; cut past loading spinners and leftover dialogs; simulate native steps (e.g.
`camera: { from, to, image }` on a segment) instead of letting things just appear; the demo cook has an
illustrated avatar — no real people, names or emails on screen.

## How capture works

Headless Chromium captures 3× phone frames at only ~7 fps, so during a take the page runs 5× slower
(JS timers, `requestAnimationFrame`, `performance.now`/`Date.now`, CSS animations). Frames are stamped in
app time and resampled to a steady 30 fps clip with a JSON sidecar of taps, marks and loading spans
(when the page spinner or skeleton recipe cards are on screen). A watchdog stops a
take if no frame arrives for 45 s.

## Not in git

`.data/` (recipe snapshot), `.assets/` (private inputs: family photos such as `note.jpg`/`cake.jpg`,
AI-extraction fixtures under `functions/`, `music.mp3`), `.cache/`, `.render-public/`, `out/`, and
`.env` — which holds `REMOTION_SITE_URL` for the end card, so the site's hostname stays out of the repo.

Music: "Walking in the Park" by Diego Nava (Mixkit free license, no attribution required); `sync`
downloads it into `.assets/` when missing.
