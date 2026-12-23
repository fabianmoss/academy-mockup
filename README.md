# German Music Cultures

**An interactive repository and compendium of diverse heritages and creativities in a
post-migration society.**

A rapid-prototype web repository whose opening collection pairs ten vocal recordings from
*Les Voix du Monde / Voices of the World* (Le Chant du Monde, 1996) with analyses computed from
the audio itself:
beat and tempo, pitch tracking, tonal-center estimation, self-similarity matrices and
voice quality.

The album source is a single YouTube upload whose description contains the track timestamps
used to split the audio: <https://www.youtube.com/watch?v=l2_6FqiNfdU>.

The repository features an opening audiovisual item, **El Hilwa Di** (Arabic tradition), using
the 0:05–4:15 segment of <https://www.youtube.com/watch?v=xtzz7hsm3Gk>. Its audio is analysed
with the same pipeline and the YouTube video is embedded alongside the charts; twelve
placeholder manual annotations are distributed across the clip.

The default landing view is a repository overview grouped into a 3×2 grid of **Musical
Culture Units (MCUs)**, with search and filters by MCU, media type and collection. Item pages include an
**About this item** provenance/rights metadata panel, tabbed analysis figures with collapsible
method details, and an **About & Methods** drawer. Metadata and rights fields are placeholders
pending editorial review.

### Musical Culture Units

| MCU | Name | Current example |
|-----|------|-----------------|
| MCU1 | Turkish | *Keklik Gibi* |
| MCU2 | Andean (Southern Cone) | *Rituel des origines du monde* |
| MCU3 | African choral | *Chœur imitant les trompes* |
| MCU4 | Brazilian | *Noites Cariocas* |
| MCU5 | German regional | *Shopping Zwiefacher* |
| MCU6 | Arabic art music/tarab | *El Hilwa Di* |

The eight previously included *Les Voix du Monde* mockup tracks that do not match these
project MCUs remain in `scripts/tracks.json` marked `"hidden": true` and are omitted from the
generated repository index until replacements/curation are decided.

## Collaboration

This repository is a collaboration between:

- [Institut für Musikforschung](https://www.musikwissenschaft.uni-wuerzburg.de/),
  Julius-Maximilians-Universität Würzburg
- [CAIDAS – Center for Artificial Intelligence and Data Science](https://www.caidas.uni-wuerzburg.de/),
  Julius-Maximilians-Universität Würzburg
- [ZPD – Zentrum für Philologie und Digitalität](https://www.uni-wuerzburg.de/zpd/),
  Julius-Maximilians-Universität Würzburg
- [Staatliches Institut für Musikforschung Preußischer Kulturbesitz](https://www.simpk.de/), Berlin

## Repository examples

| MCU | Piece | Region | Source segment |
|-----|-------|--------|----------------|
| MCU1 | Keklik Gibi | Anatolia, Turkey | 00:00–04:02 (YouTube) |
| MCU2 | Rituel des origines du monde | Paraguay | 02:24–05:56 |
| MCU3 | Chœur imitant les trompes | Central African Republic | 02:58:24–02:59:44 |
| MCU4 | Noites Cariocas | Brazil | 00:00–06:33 (YouTube) |
| MCU5 | Shopping Zwiefacher | Bavaria, Germany | 00:00–03:30 (YouTube) |
| MCU6 | El Hilwa Di | Arabic tradition | 00:05–04:15 (YouTube) |

The eight previously included mockup tracks that do not match the six project MCUs remain in
`scripts/tracks.json` marked `"hidden": true` and are omitted from the repository overview.

## Quick start

Prerequisites: Node 20+, `uv`, `ffmpeg`/`ffprobe`, network access for the one-time audio fetch.

```bash
# Python analysis environment
uv venv .venv --python 3.12
uv pip install --python .venv/bin/python librosa soundfile praat-parselmouth essentia yt-dlp

# Frontend dependencies
npm install

# Audio clips are included in public/audio; fetch-audio can recreate them
npm run fetch-audio

# (optional) refresh the full 105-track album index from the video description
npm run album

# Analyses are included in public/data; regenerate them with:
# npm run analyze

# Synthetic estimator sanity checks
npm run validate

npm run dev
```

Then open the local URL printed by Vite (normally
<http://localhost:5173/academy-mockup/>; the base path matches the GitHub project Pages
URL). The local site is also behind the same client-side passphrase gate as the published
edition.

Notes:

- `public/audio/` contains the selected album MP3 clips plus the El Hilwa Di clip. They are
  included in the public deployment for this research mockup; recordings remain the property
  of their rights holders. `npm run fetch-audio` can recreate the clips from each item's
  source video (pass track IDs to fetch a subset).
- Video items embed the source through the YouTube IFrame API; no local video file is stored.
  Playback, charts, waveform and annotation timings share the local clip timebase (source
  segment start = local time 0).
- Manual annotations live in `video.annotations` on each track in `scripts/tracks.json` and
  are copied into the analysis/index JSON. Replace the placeholder labels, bodies and
  timestamps with real annotations as needed.
- `npm run analyze` runs the full Python pipeline over `public/audio/*.mp3`. Pass track IDs
  to analyse a subset, e.g. `.venv/bin/python scripts/fetch_audio.py el-hilwa-di`,
  `.venv/bin/python scripts/analyze.py el-hilwa-di`, then run
  `.venv/bin/python scripts/rebuild_index.py`. For the fastest refresh, run the subset and
  rebuild the index.
- `public/data/*.json` holds the computed analysis payloads (including multi-estimator
  diagnostics and multi-pitch salience for every track), so the UI can be built and
  inspected without re-running Python.
- Every track uses Essentia's MultiPitchKlapuri estimator and PitchSalienceFunction for
  pitch analysis, alongside the spectral-peak density, beat, tonal, SSM and
  voice-quality features.
- `npm run validate` runs small synthetic sanity checks with known tempo, a two-tone
  mixture and tonal center to confirm the estimators behave as expected.

## Publishing and access

The site is published to GitHub Pages by `.github/workflows/deploy.yml` on every push to
`main`:

<https://fabianmoss.github.io/academy-mockup/>

Access is gated by a minimal **client-side passphrase screen** (`src/PasswordGate.tsx`).
The app is not mounted until the correct passphrase is entered, and the unlock is kept in
`sessionStorage` for the current browser tab. Search indexing is discouraged with
`noindex` metadata and `public/robots.txt`.

This is casual access control, not server-side security: the built JavaScript, analysis
JSON and audio files are served as ordinary static assets and can still be fetched directly
by anyone who knows their URLs. Do not treat the gate as protection for sensitive material.

## Interaction guide

- **Repository overview:** browse items grouped by Musical Culture Unit (MCU); inactive MCUs
  are shown as disabled placeholders. Search by title, MCU, region, note or metadata; filter by
  MCU, media type and collection. Select a card to open its analysis view; use **← Repository**
  to return.
- **Seek:** click any chart (or the player waveform) to jump. Hover for time/value readouts.
- **Select a region:** drag across any chart or the player waveform. Every figure highlights
  the same region; the workbench shows region-level summaries for mean multi-pitch f0 candidates
  and coverage, pitch-class peak, HNR and spectral centroid. You can **Loop region** or **Zoom
  to region**.
- **Zoom & pan:** after zooming, all time-based charts (including the SSM crop and novelty
  curve) redraw over the visible window. Use **Pan back / Pan forward / Reset zoom** in the
  workbench; the player waveform shows the active viewport.
- **A↔B audition on the SSM:** hover a cell to read the two times and similarity; click it to
  play 4-second excerpts centred on those moments in sequence (A then B). Toggle **Loop A/B**
  or **Replay A→B**, and the A/B markers appear across charts and the player waveform.
- **Figure tabs:** the analysis figures are shown one at a time in a tab bar above the
  figure area; select a tab (or use left/right arrow keys) to switch figures.
- **Multi-pitch figure:** hover the Figure 2 salience field on any track to list the
  concurrent f0 candidates at that moment; click to seek, drag to select a region, and
  zoom/pan like the other time charts.
- **Multi-estimator diagnostics:** each figure carries a diagnostic strip (e.g. DP/PLP/
  autocorrelation tempo agreement, multi-pitch candidate statistics and coverage, quarter
  stability and CENS↔CQT center agreement, HNR coverage). Warning-coloured entries flag
  conflicting or sparse evidence; badges summarize the overall reliability. Long method notes
  are available under **Method details** inside each figure; the About & Methods drawer gives a
  concise overview.
- **About & Methods / About this item:** the masthead opens a methods drawer covering project
  context, MCUs, estimators, video/annotations and rights. Each item has a collapsible
  provenance panel with placeholder metadata fields for MCU, collection, performers, recording,
  language, rights holder, licence and citation/reuse notes.
- **Embedded video:** video items show an embedded YouTube player synced with the bottom
  transport controls, waveform, selection/loop state and chart clicks. Annotation timings
  are relative to the analysed clip (local time 0 = source segment start).
- **Manual annotations:** annotations appear as compact dot/tick markers on all time charts
  and the player waveform (hover for a tooltip with time and label), in a filterable
  scrollable annotation browser beside the video on wide screens (stacked below on narrower
  screens) with text search, and as an overlay caption during each annotation window. Every
  video item currently carries twelve placeholder annotations.
- **Interpretive notes:** every piece has a short curatorial caution describing where
  generic analysis assumptions are strained (e.g. overtone singing, dense ensemble
  textures, non-12-TET tuning).

## What each figure shows

1. **Beat & tempo tracking** — waveform silhouette, onset-strength envelope, beat markers,
   tempo estimate, pulse-clarity score, tempogram candidates, and a three-way estimator check
   (dynamic-programming tracker, PLP pulse train, onset autocorrelation). Weakly periodic or
   free-rhythm material keeps a faint/dashed grid and is labelled as ambiguous rather than
   forced.
2. **Pitch tracking** — every track shows a multi-pitch view: harmonic pitch-salience
   background (Essentia `PitchSalienceFunction`, 24 bins/octave, smoothed and scaled against a
   global high percentile) with overlaid concurrent f0 trajectories from Essentia
   `MultiPitchKlapuri` (80–1200 Hz). Isolated single-frame detections are omitted from the
   overlay to keep trajectories legible; octave/harmonic duplicates remain possible.
   Spectral-peak density is reported as an additional harmonic-complexity diagnostic.
3. **Tonal center estimation** — pitch-class profile (CENS chroma), circular rose diagram,
   fine-resolution pitch-class trajectory heatmap (lightly smoothed CQT chroma, up to 480
   frames per clip), tuning offset, candidate pitch classes, four-quarter stability and
   agreement with an independent CQT chroma profile. The UI deliberately avoids Western
   key/mode names; 12-TET names are shown only as approximate references.
4. **Self-similarity matrix** — cosine similarity over standardized CENS chroma + MFCC
   features (120 frames per clip), with a checkerboard-kernel novelty curve below. Darker
   cells indicate higher similarity. Click cells for A↔B audition; zoom crops the matrix.
5. **Voice quality & timbre** — harmonics-to-noise ratio (Praat), spectral centroid and
   spectral flatness over time, with HNR coverage indicating how much of the clip yielded
   reliable harmonicity values.

All charts share one timebase and update together under zoom/selection. The persistent bottom
player has transport controls, a waveform scrubber with drag selection, A/B markers and
viewport indicator.

## Project structure

```text
scripts/
  tracks.json        # track metadata/annotations, MCU assignment and hidden reference items
  mcus.json          # project MCU registry (MCU1–MCU6)
  fetch_audio.py     # yt-dlp + ffmpeg clip extraction (per-track sourceUrl)
  analyze.py         # librosa + parselmouth (HNR) + essentia features + diagnostics -> public/data/*.json
  rebuild_index.py   # builds public/data/index.json from per-track analyses
  build_album.py     # parses full tracklist from the video description
  validate_pipeline.py # synthetic checks + track metadata/MCU/annotation validation
src/
  App.tsx            # app shell, repository item view, playback/workbench, figure tabs
  components/        # RepositoryOverview, TrackSidebar, TrackHeader, FigurePanel,
                     # AnnotationBrowser, PlayerDock, ItemMetadataPanel, MethodsDrawer, Colophon
  utils.ts           # assetUrl, clamp, median helpers
  PasswordGate.tsx   # client-side passphrase screen
  charts.tsx         # custom Canvas charts, zoom/selection/A-B overlays, PlotSurface
  youtube.ts         # YouTube IFrame API loader/types for embedded video items
  styles.css         # academic-paper visual language
  types.ts           # analysis/metadata payload types
public/
  data/              # generated JSON (album.json, index.json, per-track analyses)
  audio/             # playback clips included in the deployment
  logos/             # institutional partner logos linked in the footer
.github/
  workflows/deploy.yml # build and deploy dist/ to GitHub Pages
```

## Method caveats

These are exploratory signal-processing estimates intended for listening and visual
exploration, not authoritative musicological transcriptions:

- Field recordings with multiple singers, noise, or free rhythm break the assumptions of
  single-pitch trackers and steady-beat estimators; confidence badges and captions call this
  out rather than hiding it. Multi-pitch estimates on vocal recordings are exploratory: they
  can include octave/harmonic duplicates and cannot reliably resolve microtonal tuning.
- Tonal-center labels use approximate 12-TET note names as a reading aid only.
- The album timestamps come from the video description and include at least one
  out-of-order entry; the selected ten avoid that anomaly.
- All video annotations are currently placeholder text and times, intended to be replaced with
  curated annotation notes.
- Embedded YouTube playback depends on YouTube's IFrame API being reachable in the browser;
  analyses and charts come from the locally stored audio clip.
- `scripts/validate_pipeline.py` provides synthetic sanity checks (known 120 BPM pulse,
  220 + 330 Hz two-tone multi-pitch mixture, A pitch-class center) plus track metadata, MCU
  and annotation consistency checks, not a substitute for human annotation of real field
  recordings.
- MCU labels/assignments, performers/recording details, rights statements, licences and
  annotation text are placeholders in this mockup and should be reviewed before public
  scholarly use. Unmatched existing mockup tracks are hidden from the repository overview but
  retained in `scripts/tracks.json` for reference.

## Tech

- Frontend: Vite, React, TypeScript, hand-drawn Canvas/SVG charts (no chart library),
  Newsreader / IBM Plex fonts, custom CSS, YouTube IFrame API for video items.
- Analysis: Python 3.12 (`uv`), librosa, numpy/scipy, soundfile, praat-parselmouth,
  essentia (multi-pitch / harmonic salience), yt-dlp + ffmpeg for audio acquisition.
