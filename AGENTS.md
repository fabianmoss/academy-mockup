# AGENTS.md

Guidance for coding agents working in this repository.

## Project summary

*Les Voix du Monde — Analytical Listening Atlas* is a static research/mockup web app that
pairs 10 field recordings from the album *Les Voix du Monde* (Le Chant du Monde, 1996) with
audio-derived analyses and playback-linked visualizations in an academic-paper style.

- **Frontend:** Vite 6, React 18, TypeScript, hand-drawn Canvas/SVG charts (no chart library),
  custom CSS in `src/styles.css`.
- **Analysis:** Python 3.12 via `uv`; librosa, numpy/scipy, soundfile, praat-parselmouth,
  essentia; yt-dlp + ffmpeg only for re-fetching audio.
- **Hosting:** GitHub Pages project site at <https://fabianmoss.github.io/academy-mockup/>,
  deployed from `main` by GitHub Actions.

## Commands

```bash
# Frontend (Node 20+)
npm install
npm run dev        # http://localhost:5173/academy-mockup/
npm run build      # tsc -b && vite build -> dist/
npm run validate   # synthetic checks via .venv/bin/python

# Python environment (first-time or fresh machine)
uv venv .venv --python 3.12
uv pip install --python .venv/bin/python librosa soundfile praat-parselmouth essentia yt-dlp

# Analysis / data
npm run analyze    # scripts/analyze.py + scripts/rebuild_index.py
.venv/bin/python scripts/analyze.py <track-id>   # refresh a subset
.venv/bin/python scripts/rebuild_index.py        # rebuild index after tracks.json changes
npm run fetch-audio  # recreate public/audio/*.mp3 from the YouTube source (optional; clips are committed)
npm run album        # refresh full 105-entry tracklist -> public/data/album.json
```

`npm run validate` and the Python scripts expect the virtualenv at `.venv/bin/python`.

## Repository layout

- `src/App.tsx` — page layout, track switching, playback/audio state, region selection,
  zoom/pan, A/B audition workbench, figure composition, diagnostics and captions.
- `src/charts.tsx` — custom Canvas charts: `PlotSurface` (shared seek/hover/drag-select/
  zoom/markers layer), `BeatChart`, `MultiPitchChart`, `PitchClassRose`, `ChromaHeatmap`,
  `SsmChart`, `NoveltyChart`, `FormantScatter`, `FormantTrack`, `QualityChart`,
  `PlayerWaveform`.
- `src/PasswordGate.tsx` — client-side passphrase gate; mounts `<App />` only after unlock
  and remembers unlock in `sessionStorage`.
- `src/types.ts` — TypeScript interfaces mirroring the analysis JSON payloads.
- `src/styles.css` — design tokens (`:root` variables), academic-paper styling, workbench,
  overlays, gate and responsive rules.
- `scripts/tracks.json` — the 10 selected tracks, timestamps and interpretive notes.
- `scripts/analyze.py` — librosa/parselmouth/essentia feature extraction + diagnostics.
- `scripts/rebuild_index.py` — builds `public/data/index.json` from per-track JSONs.
- `scripts/build_album.py` — parses the full tracklist from the video description.
- `scripts/fetch_audio.py` — yt-dlp/ffmpeg clip acquisition.
- `scripts/validate_pipeline.py` — synthetic sanity checks.
- `public/data/` — committed generated analyses and album/index metadata.
- `public/audio/` — committed MP3 clips used by the player.
- `.github/workflows/deploy.yml` — build and deploy `dist/` to GitHub Pages on pushes to
  `main` (or manual dispatch).

## Architecture and conventions

- **Base path:** Vite uses `base: '/academy-mockup/'`. All runtime fetches and audio URLs must
  go through `assetUrl()` in `src/App.tsx` (leading `/data/...` or `/audio/...` values in the
  JSON payloads are resolved there). Do not hardcode absolute root paths in new browser code.
- **All tracks use multi-pitch analysis:** there are no monophonic/polyphonic/diphonic tags or
  PYIN/YIN path. `pitch` in each track JSON is the multi-pitch payload from Essentia
  `MultiPitchKlapuri` + `PitchSalienceFunction` (80–1200 Hz, 24 bins/octave, up to 480
  salience time bins, 2048/1024 frame/hop at 44.1 kHz). Keep this uniform across tracks.
- **Tonal Figure 3:** long-term profile uses CENS chroma; the time heatmap uses lightly
  smoothed CQT chroma at up to 480 frames (`chromaFrames`, `chromaTimes` as frame centers).
- **Multi-pitch Figure 2:** background salience is scaled against a global high percentile
  (not per frame), lightly smoothed in time; overlaid trajectories connect detections within
  80 cents across adjacent displayed frames. Single-frame outliers are omitted in
  `MultiPitchChart` to keep the view legible. Octave/harmonic duplicates remain possible and
  are documented in the UI.
- **Shared interaction:** all time charts use the same `ChartInteraction` (`view`,
  `selection`, `onSelectRange`, `markers`) and should support hover readouts, click-to-seek,
  drag selection, zoom/pan, loop-region and A/B markers consistently. New charts should use
  `PlotSurface` unless there is a good reason not to.
- **Analysis estimates are exploratory:** avoid forcing Western key/mode names; use
  approximate pitch-class references. Keep reliability diagnostics/warnings honest and update
  captions/method notes when changing estimators.
- **Data regeneration:** after changing `scripts/analyze.py`, methodNotes or track metadata,
  rerun `npm run analyze` (or targeted `scripts/analyze.py <id>` plus
  `scripts/rebuild_index.py`) and commit the regenerated `public/data/*.json`.
- **Validation:** if you add/change estimators, update `scripts/validate_pipeline.py` and run
  `npm run validate` in addition to `npm run build`.
- **Generated/untracked files:** do not commit `node_modules/`, `.venv/`, `dist/`, `.cache/`,
  `__pycache__/`, `*.tsbuildinfo`. Audio files in `public/audio/` are intentionally included.

## Testing and QA

- Run `npm run build` after TypeScript/React/CSS changes; run `npm run validate` after
  analysis changes.
- For UI changes, verify in a browser across several tracks (including track switching,
  password gate, audio playback, chart hover/seek/drag selection/zoom/pan and mobile layout).
  A local Playwright install exists in `.venv`; Chrome is at `/usr/bin/google-chrome` on the
  development machine.
- The deployed site is password-gated on the client; automated browser tests must first enter
  the passphrase in `#gate-password` and submit the gate form.

## Deployment notes

- Pushing to `main` triggers `.github/workflows/deploy.yml`, which runs `npm ci`,
  `npm run build`, uploads `dist/`, and deploys to GitHub Pages.
- The password gate is casual access control only, not server-side security: all built JS,
  JSON and audio are ordinary static assets reachable directly by URL. Do not put secrets or
  sensitive data in the repo.
- `public/` holds copyrighted recordings for this research mockup; keep the UI caveat about
  rights holders and do not add unrelated copyrighted media.
