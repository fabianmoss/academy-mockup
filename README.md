# Les Voix du Monde — Analytical Listening Atlas

A rapid-prototype web mockup that pairs ten vocal recordings from *Les Voix du Monde /
Voices of the World* (Le Chant du Monde, 1996) with analyses computed from the audio itself:
beat and tempo, pitch tracking, tonal-center estimation, self-similarity matrices, formants,
and voice quality.

The album source is a single YouTube upload whose description contains the track timestamps
used to split the audio: <https://www.youtube.com/watch?v=l2_6FqiNfdU>.

## Selected pieces

| # | Piece | Region | Album segment |
|---|-------|--------|---------------|
| 1 | Appels de labour | Poitou-Charentes, France | 00:00–01:16 |
| 2 | Rituel des origines du monde | Paraguay | 02:24–05:56 |
| 3 | Chant funèbre | Albania | 07:12–09:30 |
| 4 | Chant individuel | Irian Jaya | 11:14–13:32 |
| 5 | Deux chants diphoniques | Mongolia | 13:32–15:16 |
| 6 | Chœur kecak | Indonesia | 15:16–18:20 |
| 7 | Chant yodle | Malawi | 01:03:56–01:05:21 |
| 8 | Chant de style dhrupad | India | 01:19:26–01:21:40 |
| 9 | Chant de table Gourie | Georgia | 02:16:52–02:20:00 |
| 10 | Chœur imitant des trompes | Central African Republic | 02:58:24–02:59:44 |

The sidebar also exposes the full 105-entry tracklist parsed from the video description;
only the ten selected pieces are clickable/analysed in this prototype.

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

- `public/audio/` contains the 10 selected MP3 clips used by the player. They are included
  in the public deployment for this research mockup; recordings remain the property of
  their rights holders. `npm run fetch-audio` can recreate the clips from the source video
  if needed.
- `npm run analyze` runs the full Python pipeline over `public/audio/*.mp3`. Pass track IDs
  to analyse a subset, e.g. `.venv/bin/python scripts/analyze.py appels-de-labour`, then run
  `.venv/bin/python scripts/rebuild_index.py`. For the fastest refresh, run the subset and
  rebuild the index.
- `public/data/*.json` holds the computed analysis payloads (including multi-estimator
  diagnostics and multi-pitch salience for every track), so the UI can be built and
  inspected without re-running Python.
- Every track uses Essentia's MultiPitchKlapuri estimator and PitchSalienceFunction for
  pitch analysis, alongside the spectral-peak density, beat, tonal, SSM, formant and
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

- **Seek:** click any chart (or the player waveform) to jump. Hover for time/value readouts.
- **Select a region:** drag across any chart or the player waveform. Every figure highlights
  the same region; the workbench shows region-level summaries for mean multi-pitch f0 candidates and
  coverage, pitch-class peak, HNR, spectral centroid and formants. You can **Loop region** or **Zoom to
  region**.
- **Zoom & pan:** after zooming, all time-based charts (including the SSM crop and novelty
  curve) redraw over the visible window. Use **Pan back / Pan forward / Reset zoom** in the
  workbench; the player waveform shows the active viewport.
- **A↔B audition on the SSM:** hover a cell to read the two times and similarity; click it to
  play 4-second excerpts centred on those moments in sequence (A then B). Toggle **Loop A/B**
  or **Replay A→B**, and the A/B markers appear across charts and the player waveform.
- **Interactive vowel space:** in the Figure 5 formant scatter, hover any point to read its
  timestamp and F1/F2 values and click it to seek; points outside the active selection or zoom
  window fade, and a ring tracks the nearest formant frame to the playhead.
- **Multi-pitch figure:** hover the Figure 2 salience field on any track to list the
  concurrent f0 candidates at that moment; click to seek, drag to select a region, and
  zoom/pan like the other time charts.
- **Multi-estimator diagnostics:** each figure carries a diagnostic strip (e.g. DP/PLP/
  autocorrelation tempo agreement, multi-pitch candidate statistics and coverage, quarter
  stability and CENS↔CQT center agreement, formant reliability and spread, HNR coverage).
  Warning-coloured entries flag conflicting or sparse evidence; badges summarize the overall
  reliability.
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
5. **Formants & vowel space** — Praat/Burg F1–F2 scatter coloured by time plus F1/F2
   trajectories, with reliable-frame fraction and median-absolute-deviation spread
   diagnostics. Estimates are sparse or unreliable for noisy/multi-singer recordings and the
   badge/diagnostics say so.
6. **Voice quality & timbre** — harmonics-to-noise ratio (Praat), spectral centroid and
   spectral flatness over time, with HNR coverage indicating how much of the clip yielded
   reliable harmonicity values.

All charts share one timebase and update together under zoom/selection. The persistent bottom
player has transport controls, a waveform scrubber with drag selection, A/B markers and
viewport indicator.

## Project structure

```text
scripts/
  tracks.json        # the 10 selected pieces + timestamps
  fetch_audio.py     # yt-dlp + ffmpeg clip extraction
  analyze.py         # librosa + parselmouth + essentia feature extraction + diagnostics -> public/data/*.json
  rebuild_index.py   # builds public/data/index.json from per-track analyses
  build_album.py     # parses full tracklist from the video description
  validate_pipeline.py # synthetic sanity checks for tempo/multi-pitch/tonal/formants
src/
  App.tsx            # page layout, track switching, workbench, A/B audition, player state
  PasswordGate.tsx   # client-side passphrase screen
  charts.tsx         # custom Canvas charts, zoom/selection/A-B overlays, PlotSurface
  styles.css         # academic-paper visual language
  types.ts           # analysis payload types
public/
  data/              # generated JSON (album.json, index.json, per-track analyses)
  audio/             # playback clips included in the deployment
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
- Formant tracking can latch onto harmonics, noise, or wrong formants in dense textures.
- The album timestamps come from the video description and include at least one
  out-of-order entry; the selected ten avoid that anomaly.
- `scripts/validate_pipeline.py` provides synthetic sanity checks (known 120 BPM pulse,
  220 + 330 Hz two-tone multi-pitch mixture, A pitch-class center, Praat formant extraction),
  not a substitute for human annotation of real field recordings.

## Tech

- Frontend: Vite, React, TypeScript, hand-drawn Canvas/SVG charts (no chart library),
  Newsreader / IBM Plex fonts, custom CSS.
- Analysis: Python 3.12 (`uv`), librosa, numpy/scipy, soundfile, praat-parselmouth,
  essentia (multi-pitch / harmonic salience), yt-dlp + ffmpeg for audio acquisition.
