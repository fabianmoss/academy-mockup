# AGENTS.md

Guidance for coding agents working in this repository.

## Project summary

*German Music Cultures: An interactive repository and compendium of diverse heritages and
creativities in a post-migration society* is a static research web app. Its opening collection
pairs 10 field recordings from the album *Les Voix du Monde* (Le Chant du Monde, 1996) with
audio-derived analyses and playback-linked visualizations in an academic-paper style, plus one
audiovisual item, *El Hilwa Di* (Arabic tradition): its audio is analysed the same way and an
embedded YouTube clip with placeholder annotations plays in sync with the charts.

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
npm run fetch-audio  # recreate public/audio/*.mp3 from each source (optional; clips are committed)
.venv/bin/python scripts/fetch_audio.py el-hilwa-di  # fetch one item
npm run album        # refresh full 105-entry tracklist -> public/data/album.json
```

`npm run validate` and the Python scripts expect the virtualenv at `.venv/bin/python`.
There is no lint or unit-test script; `npm run build` (strict `tsc -b`) and
`npm run validate` are the checks. `npm run preview` serves the production build.

## Repository layout

- `src/App.tsx` — app shell, repository/item view switching, media playback helpers,
  workbench, figure tabs and comparison logic.
- `src/components/` — extracted UI: `RepositoryOverview`, `TrackSidebar`, `TrackHeader`,
  `FigurePanel` (tabs + figure panels), `AnnotationBrowser`, `PlayerDock`,
  `ItemMetadataPanel`, `MethodsDrawer`, `Colophon`.
- `src/utils.ts` — shared `assetUrl`, `clamp`, `median` helpers.
- `src/youtube.ts` — YouTube IFrame API loader and player types for video items.
- `src/charts.tsx` — custom Canvas charts: `PlotSurface` (shared seek/hover/drag-select/
  zoom/markers layer), `BeatChart`, `MultiPitchChart`, `PitchClassRose`, `ChromaHeatmap`,
  `SsmChart`, `NoveltyChart`, `QualityChart`, `PlayerWaveform`.
- `src/PasswordGate.tsx` — client-side passphrase gate; mounts `<App />` only after unlock
  and remembers unlock in `sessionStorage`.
- `src/types.ts` — TypeScript interfaces mirroring the analysis JSON payloads.
- `src/styles.css` — design tokens (`:root` variables), academic-paper styling, workbench,
  overlays, gate and responsive rules.
- `scripts/tracks.json` — all track metadata (including `hidden` reference items),
  timestamps, video metadata, manual annotations (`video.annotations`), `mcuId`/`mcu`
  assignment and placeholder `metadata` (collection, performers, recording, language, rights,
  licence, citation). Hidden items are skipped when building `index.json`.
- `scripts/mcus.json` — project MCU registry (MCU1 Turkish, MCU2 Andean (Southern Cone),
  MCU3 African choral, MCU4 Brazilian, MCU5 German regional, MCU6 Arabic art music/tarab);
  inactive MCUs have no visible items and render as disabled overview groups.
- `scripts/analyze.py` — librosa/parselmouth (HNR)/essentia feature extraction + diagnostics.
- `scripts/rebuild_index.py` — builds `public/data/index.json` from per-track JSONs.
- `scripts/build_album.py` — parses the full tracklist from the video description.
- `scripts/fetch_audio.py` — yt-dlp/ffmpeg clip acquisition; uses each track's `sourceUrl`
  (falling back to the album video).
- `scripts/validate_pipeline.py` — synthetic estimator checks plus track metadata, video
  and annotation validation.
- `public/data/` — committed generated analyses and album/index metadata.
- `public/audio/` — committed MP3 clips used by the player.
- `public/logos/` — institutional partner logos linked in the footer.
- `.github/workflows/deploy.yml` — build and deploy `dist/` to GitHub Pages on pushes to
  `main` (or manual dispatch).

## Architecture and conventions

- **Base path:** Vite uses `base: '/academy-mockup/'`. All runtime fetches, logos and media
  URLs must go through `assetUrl()` in `src/utils.ts` (leading `/data/...` or `/audio/...`
  values in JSON payloads are resolved there). Do not hardcode absolute root paths in new
  browser code.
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
- **Repository view & MCUs:** the default view is the repository overview
  (`RepositoryOverview`), grouped by the `mcus.json` registry and filterable by
  search/MCU/media type/collection. Inactive MCUs (no visible items) remain visible as
  disabled placeholder groups. Selecting an item opens the analysis view via `selectTrack`;
  `showOverview` clears the selection and hides the player. Keep metadata/MCU fields optional
  in types and tolerant in the overview so placeholder records remain valid.
- **Metadata/provenance/methods:** item metadata is optional and rendered by
  `ItemMetadataPanel`; `MethodsDrawer` holds consolidated About/Methods copy. Keep long
  methodology text out of captions/footers and behind method disclosures or the drawer.
- **Shared interaction:** all time charts use the same `ChartInteraction` (`view`,
  `selection`, `onSelectRange`, `markers`) and should support hover readouts, click-to-seek,
  drag selection, zoom/pan, loop-region and A/B markers consistently. New charts should use
  `PlotSurface` unless there is a good reason not to.
- **Shell/player layout:** `.app-shell` is a viewport-height flex column; masthead/layout/
  footer scroll inside `.page-scroll`, and `.player-dock` is a non-overlapping bottom flex row
  (not `position: fixed`). Add new bottom UI within that flex structure so it cannot cover the
  footer.
- **Audiovisual items:** optional `video: { provider: 'youtube', videoId, annotations }`
  plus `sourceUrl` on a track in `scripts/tracks.json`. Video playback uses the YouTube IFrame
  API (`src/youtube.ts`), not a local MP4; audio is still fetched to `public/audio/<id>.mp3`
  for analysis. Local analysis time 0 maps to source video timestamp `albumStart`, and clip
  end maps to `albumEnd`; update the shared media helpers in `App.tsx`
  (`readMediaTime`/`writeMediaTime`/`playMedia`/`pauseMedia`) rather than touching audio-only
  refs so transport, charts, selection/loop, A/B and annotations stay synced.
- **Figures:** the analysis figures are tabbed, one panel visible at a time (see
  `src/components/FigurePanel.tsx`); method notes are collapsed in `.fig-method-details`.
- **Manual annotations:** `video.annotations` entries are
  `{ id, start, end?, label, body }` in local clip seconds. They render as compact dot/tick
  markers (hover tooltip only, labels stay for A/B) on charts and the player waveform, a
  filterable scrollable annotation browser beside the video on wide screens (below on narrow
  screens), and an active overlay caption during `start..end` (default 8 s). Changing
  annotations requires refreshing the per-track JSON (rerun targeted
  `scripts/analyze.py <id>`) and `scripts/rebuild_index.py`.
- **Analysis estimates are exploratory:** avoid forcing Western key/mode names; use
  approximate pitch-class references. Keep reliability diagnostics/warnings honest and update
  captions/method notes when changing estimators.
- **Data regeneration:** after changing `scripts/analyze.py`, methodNotes or track metadata,
  rerun `npm run analyze` (or targeted `scripts/analyze.py <id>` plus
  `scripts/rebuild_index.py`) and commit the regenerated `public/data/*.json`.
- **Validation:** if you add/change estimators, update `scripts/validate_pipeline.py` and run
  `npm run validate` in addition to `npm run build`. Metadata checks verify track files and
  video annotations; edit `video.annotations` placeholders as real annotations become available.
- **Generated/untracked files:** do not commit `node_modules/`, `.venv/`, `dist/`, `.cache/`,
  `__pycache__/`, `*.tsbuildinfo`. Audio files in `public/audio/` are intentionally included.

## Testing and QA

- Run `npm run build` after TypeScript/React/CSS changes; run `npm run validate` after
  analysis changes.
- For UI changes, verify in a browser across overview search/filtering, MCU groups,
  track switching, password gate, metadata/methods panels, audio and embedded-video playback,
  video/chart sync, annotations, chart hover/seek/drag selection/zoom/pan and mobile layout.
  A local Playwright install exists in `.venv`; Chrome is at `/usr/bin/google-chrome` on the
  development machine.
- The deployed site is password-gated on the client; automated browser tests must first enter
  the passphrase (currently `academyproject`, defined in `src/PasswordGate.tsx`) in
  `#gate-password` and submit the gate form, or set `sessionStorage['atlas-unlocked'] = '1'`.

## Deployment notes

- Pushing to `main` triggers `.github/workflows/deploy.yml`, which runs `npm ci`,
  `npm run build`, uploads `dist/`, and deploys to GitHub Pages.
- The password gate is casual access control only, not server-side security: all built JS,
  JSON and audio are ordinary static assets reachable directly by URL. Do not put secrets or
  sensitive data in the repo.
- `public/` holds copyrighted recordings for this research mockup; keep the UI caveat about
  rights holders and do not add unrelated copyrighted media.
