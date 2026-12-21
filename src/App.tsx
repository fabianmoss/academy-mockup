import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  BeatChart,
  ChromaHeatmap,
  FormantScatter,
  FormantTrack,
  NOTE_NAMES,
  MultiPitchChart,
  PitchClassRose,
  PlayerWaveform,
  QualityChart,
  SsmChart,
  NoveltyChart,
  formatTime,
  formatTimePrecise,
  formatTimeRange,
} from './charts';
import type { ChartInteraction, TimeMarker, TimeView } from './charts';
import type { AlbumData, IndexData, TrackData } from './types';

type BadgeTone = 'good' | 'warn' | 'neutral';
type DiagItem = { label: string; value: string; warn?: boolean };
type ABPhase = 'A' | 'B' | 'done';

function pct(v: number): string {
  return `${Math.round(v * 100)}%`;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function assetUrl(path: string): string {
  const base = import.meta.env.BASE_URL || '/';
  return `${base.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function segmentAround(t: number, duration: number, windowSize = 4): TimeView {
  const w = Math.min(windowSize, duration);
  const start = Math.max(0, Math.min(duration - w, t - w / 2));
  return { start, end: start + w };
}

function ssmSimilarity(track: TrackData, a: number, b: number): number {
  const n = track.ssm.n;
  const ix = clamp(Math.round((a / track.duration) * (n - 1)), 0, n - 1);
  const iy = clamp(Math.round((b / track.duration) * (n - 1)), 0, n - 1);
  return (track.ssm.matrix[iy]?.[ix] ?? 0) / 255;
}

function summarizeRegion(track: TrackData, range: TimeView) {
  const start = clamp(range.start, 0, track.duration);
  const end = clamp(range.end, 0, track.duration);
  const p = track.pitch;
  let mpFrames = 0;
  let mpFramesWithTwo = 0;
  let mpTotal = 0;
  for (let i = 0; i < p.times.length; i++) {
    const t = p.times[i];
    if (t >= start && t <= end) {
      const c = p.frames[i]?.length ?? 0;
      mpTotal++;
      mpFrames += c;
      if (c >= 2) mpFramesWithTwo++;
    }
  }

  const frames = track.tonal.chromaFrames;
  const n = frames.length;
  const i0 = clamp(Math.floor((start / track.duration) * n), 0, Math.max(0, n - 1));
  const i1 = clamp(Math.ceil((end / track.duration) * n), i0 + 1, n);
  const profile = new Array<number>(12).fill(0);
  for (let i = i0; i < i1 && i < n; i++) {
    frames[i].forEach((v, k) => {
      profile[k] += v;
    });
  }
  let topPc = 0;
  profile.forEach((v, i) => {
    if (v > profile[topPc]) topPc = i;
  });

  const q = track.quality;
  const hnrs: number[] = [];
  const centroids: number[] = [];
  q.times.forEach((t, i) => {
    if (t >= start && t <= end) {
      if (q.hnr[i] != null) hnrs.push(q.hnr[i] as number);
      if (q.centroid[i] != null) centroids.push(q.centroid[i] as number);
    }
  });

  const fpts = track.formants.points.filter((pt) => pt[0] >= start && pt[0] <= end);
  return {
    span: end - start,
    mpMeanVoices: mpTotal ? mpFrames / mpTotal : 0,
    mpMultiPct: mpTotal ? mpFramesWithTwo / mpTotal : 0,
    topPc: NOTE_NAMES[topPc],
    medHnr: median(hnrs),
    medCentroid: median(centroids),
    medF1: median(fpts.map((pt) => pt[1])),
    medF2: median(fpts.map((pt) => pt[2])),
  };
}

function Figure({
  number,
  title,
  badge,
  tone = 'neutral',
  caption,
  method,
  diagnostics,
  children,
}: {
  number: number;
  title: string;
  badge?: string;
  tone?: BadgeTone;
  caption: ReactNode;
  method: string;
  diagnostics?: DiagItem[];
  children: ReactNode;
}) {
  return (
    <figure className="figure-card">
      <figcaption>
        <div className="fig-head">
          <span className="fig-num">Figure {number}</span>
          <h3 className="fig-title">{title}</h3>
          {badge && <span className={`badge ${tone}`}>{badge}</span>}
        </div>
        <p className="fig-caption">{caption}</p>
      </figcaption>
      <div className="fig-body">{children}</div>
      {diagnostics && diagnostics.length > 0 && (
        <div className="diag-row" aria-label="Estimator diagnostics">
          {diagnostics.map((d) => (
            <span key={d.label} className={`diag-item ${d.warn ? 'warn' : ''}`}>
              <span className="diag-label">{d.label}</span>
              <span className="diag-value">{d.value}</span>
            </span>
          ))}
        </div>
      )}
      <div className="fig-method">{method}</div>
    </figure>
  );
}

function TrackHeader({
  track,
  albumUrl,
  selectedCount,
}: {
  track: TrackData;
  albumUrl: string;
  selectedCount: number;
}) {
  const beatPct = Math.round(track.beat.confidence * 100);
  const tonalPct = Math.round(track.tonal.confidence * 100);
  return (
    <header className="track-header">
      <div className="track-kicker">
        <span>
          Plate {String(track.num).padStart(2, '0')} / {selectedCount} selected
        </span>
        <span className="track-region">{track.region}</span>
      </div>
      <h2>{track.title}</h2>
      <div className="track-subline">
        <span>
          Album segment {formatTimeRange(track.albumStart, track.albumEnd)} · clip{' '}
          {formatTime(track.duration)}
        </span>
        <a href={`${albumUrl}&t=${track.albumStart}s`} target="_blank" rel="noreferrer">
          Source video at {formatTime(track.albumStart)} ↗
        </a>
      </div>
      <dl className="stat-strip">
        <div>
          <dt>Tempo estimate</dt>
          <dd>
            {track.beat.bpm} <small>BPM</small>
          </dd>
          <span className="stat-note">pulse clarity {beatPct}%</span>
        </div>
        <div>
          <dt>Pitch-class center</dt>
          <dd>≈ {track.tonal.centerName}</dd>
          <span className="stat-note">confidence {tonalPct}%</span>
        </div>
        <div>
          <dt>Pitch candidates</dt>
          <dd>
            {track.pitch.meanVoices.toFixed(1)} <small>f0s / frame</small>
          </dd>
          <span className="stat-note">
            {Math.round(track.pitch.multiVoiceFraction * 100)}% frames ≥ 2 · max{' '}
            {track.pitch.maxVoices}
          </span>
        </div>
        <div>
          <dt>Voice quality</dt>
          <dd>
            {track.quality.hnrMedian == null ? '—' : track.quality.hnrMedian}{' '}
            <small>dB HNR</small>
          </dd>
          <span className="stat-note">
            centroid {Math.round(track.quality.centroidMedian)} Hz
          </span>
        </div>
      </dl>
      {track.note && (
        <p className="track-note">
          <span>Interpretive note</span>
          {track.note}
        </p>
      )}
    </header>
  );
}

function LoadingNote({ label }: { label: string }) {
  return (
    <div className="loading-note" role="status">
      <span className="loading-mark" />
      {label}
    </div>
  );
}

export default function App() {
  const [index, setIndex] = useState<IndexData | null>(null);
  const [album, setAlbum] = useState<AlbumData | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [track, setTrack] = useState<TrackData | null>(null);
  const [loadingTrack, setLoadingTrack] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  // playback-linked analysis state
  const [selection, setSelection] = useState<TimeView | null>(null);
  const [viewRange, setViewRange] = useState<TimeView | null>(null);
  const [loopSelection, setLoopSelection] = useState(false);
  const [abMode, setAbMode] = useState<{ a: number; b: number; phase: ABPhase } | null>(null);
  const [abLoop, setAbLoop] = useState(false);

  const audioRef = useRef<HTMLAudioElement>(null);
  const cacheRef = useRef<Map<string, TrackData>>(new Map());
  const requestSeq = useRef(0);
  const abPhaseRef = useRef<ABPhase>('A');

  const playbackRef = useRef({
    loopSelection: false,
    selection: null as TimeView | null,
    abMode: null as { a: number; b: number; phase: ABPhase } | null,
    abLoop: false,
    duration: 0,
  });
  playbackRef.current = {
    loopSelection,
    selection,
    abMode,
    abLoop,
    duration: track?.duration ?? 0,
  };

  const resetWorkbench = useCallback(() => {
    setSelection(null);
    setViewRange(null);
    setLoopSelection(false);
    setAbMode(null);
    setAbLoop(false);
    abPhaseRef.current = 'A';
  }, []);

  // Load index + full album list
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch(assetUrl('data/index.json')).then((r) => {
        if (!r.ok) throw new Error('Could not load index');
        return r.json() as Promise<IndexData>;
      }),
      fetch(assetUrl('data/album.json'))
        .then((r) => (r.ok ? (r.json() as Promise<AlbumData>) : null))
        .catch(() => null),
    ])
      .then(([idx, alb]) => {
        if (cancelled) return;
        setIndex(idx);
        setAlbum(alb);
        if (idx.tracks.length && !selectedId) {
          void selectTrack(idx.tracks[0].id);
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load data');
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectTrack = useCallback(
    async (id: string) => {
      const a = audioRef.current;
      if (a) a.pause();
      resetWorkbench();
      setSelectedId(id);
      setError(null);
      const cached = cacheRef.current.get(id);
      if (cached) {
        setTrack(cached);
        setLoadingTrack(false);
        setCurrentTime(0);
        return;
      }
      setTrack(null);
      setLoadingTrack(true);
      setCurrentTime(0);
      const seq = ++requestSeq.current;
      try {
        const res = await fetch(assetUrl(`data/${id}.json`));
        if (!res.ok) throw new Error(`Analysis for ${id} is not available yet`);
        const data = (await res.json()) as TrackData;
        cacheRef.current.set(id, data);
        if (seq === requestSeq.current) {
          setTrack(data);
          setLoadingTrack(false);
        }
      } catch (e) {
        if (seq === requestSeq.current) {
          setLoadingTrack(false);
          setTrack(null);
          setError(e instanceof Error ? e.message : 'Failed to load track analysis');
        }
      }
    },
    [resetWorkbench]
  );

  // Attach audio source when track changes
  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    if (!track) {
      a.removeAttribute('src');
      a.load();
      setIsPlaying(false);
      return;
    }
    a.pause();
    a.src = assetUrl(track.audio);
    a.currentTime = 0;
    a.load();
    setCurrentTime(0);
    setIsPlaying(false);
  }, [track?.id]);

  // Smooth-ish playhead updates while playing (about 20 fps), plus loop / A-B enforcement
  useEffect(() => {
    if (!isPlaying) return;
    let raf = 0;
    let last = 0;
    const tick = (ts: number) => {
      const a = audioRef.current;
      if (a) {
        const pb = playbackRef.current;
        let t = a.currentTime;
        if (pb.abMode && pb.abMode.phase !== 'done') {
          const aSeg = segmentAround(pb.abMode.a, pb.duration);
          const bSeg = segmentAround(pb.abMode.b, pb.duration);
          if (abPhaseRef.current === 'A' && t >= aSeg.end - 0.03) {
            abPhaseRef.current = 'B';
            setAbMode((prev) => (prev ? { ...prev, phase: 'B' } : prev));
            a.currentTime = bSeg.start;
            t = bSeg.start;
            setCurrentTime(t);
          } else if (abPhaseRef.current === 'B' && t >= bSeg.end - 0.03) {
            if (pb.abLoop) {
              abPhaseRef.current = 'A';
              setAbMode((prev) => (prev ? { ...prev, phase: 'A' } : prev));
              a.currentTime = aSeg.start;
              t = aSeg.start;
              setCurrentTime(t);
            } else {
              abPhaseRef.current = 'done';
              setAbMode((prev) => (prev ? { ...prev, phase: 'done' } : prev));
              a.pause();
              setIsPlaying(false);
              setCurrentTime(bSeg.end);
            }
          }
        } else if (pb.loopSelection && pb.selection) {
          if (t >= pb.selection.end - 0.025) {
            a.currentTime = pb.selection.start;
            t = pb.selection.start;
            setCurrentTime(t);
          }
        }
        if (ts - last > 50) {
          setCurrentTime(t);
          last = ts;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying]);

  const seekRaw = useCallback(
    (t: number) => {
      const a = audioRef.current;
      if (!a || !track) return;
      const clamped = clamp(t, 0, track.duration);
      a.currentTime = clamped;
      setCurrentTime(clamped);
    },
    [track]
  );

  const seek = useCallback(
    (t: number) => {
      if (abMode) {
        abPhaseRef.current = 'A';
        setAbMode(null);
      }
      seekRaw(t);
    },
    [abMode, seekRaw]
  );

  const togglePlay = useCallback(() => {
    const a = audioRef.current;
    if (!a || !track) return;
    if (a.paused) {
      if (abMode && abPhaseRef.current === 'done') {
        const seg = segmentAround(abMode.a, track.duration);
        abPhaseRef.current = 'A';
        setAbMode({ ...abMode, phase: 'A' });
        a.currentTime = seg.start;
        setCurrentTime(seg.start);
      } else if (
        loopSelection &&
        selection &&
        (a.currentTime < selection.start || a.currentTime >= selection.end - 0.03)
      ) {
        a.currentTime = selection.start;
        setCurrentTime(selection.start);
      }
      a.play().catch(() => setIsPlaying(false));
    } else {
      a.pause();
    }
  }, [track, abMode, loopSelection, selection]);

  const stepTrack = useCallback(
    (delta: number) => {
      if (!index) return;
      const idx = index.tracks.findIndex((t) => t.id === selectedId);
      if (idx < 0) return;
      const next = index.tracks[(idx + delta + index.tracks.length) % index.tracks.length];
      void selectTrack(next.id);
    },
    [index, selectedId, selectTrack]
  );

  const handleSelectRange = useCallback(
    (start: number, end: number) => {
      if (!track) return;
      const s = clamp(Math.min(start, end), 0, track.duration);
      const e = clamp(Math.max(start, end), 0, track.duration);
      if (e - s < 0.15) return;
      setSelection({ start: s, end: e });
      setLoopSelection(false);
      setAbMode(null);
      abPhaseRef.current = 'A';
    },
    [track]
  );

  const clearSelection = useCallback(() => {
    setSelection(null);
    setLoopSelection(false);
  }, []);

  const zoomToSelection = useCallback(() => {
    if (!track || !selection) return;
    const span = clamp(selection.end - selection.start, 1, track.duration);
    setViewRange({ start: selection.start, end: selection.start + span });
  }, [track, selection]);

  const panView = useCallback(
    (direction: number) => {
      if (!track || !viewRange) return;
      const span = viewRange.end - viewRange.start;
      const delta = direction * span * 0.5;
      const start = clamp(viewRange.start + delta, 0, Math.max(0, track.duration - span));
      setViewRange({ start, end: start + span });
    },
    [track, viewRange]
  );

  const auditionPair = useCallback(
    (tx: number, ty: number) => {
      const a = audioRef.current;
      if (!a || !track) return;
      const aTime = clamp(Math.min(tx, ty), 0, track.duration);
      const bTime = clamp(Math.max(tx, ty), 0, track.duration);
      setSelection(null);
      setLoopSelection(false);
      setAbLoop(false);
      abPhaseRef.current = 'A';
      setAbMode({ a: aTime, b: bTime, phase: 'A' });
      const seg = segmentAround(aTime, track.duration);
      a.currentTime = seg.start;
      setCurrentTime(seg.start);
      a.play().catch(() => setIsPlaying(false));
    },
    [track]
  );

  const replayAb = useCallback(() => {
    const a = audioRef.current;
    if (!a || !track || !abMode) return;
    const seg = segmentAround(abMode.a, track.duration);
    abPhaseRef.current = 'A';
    setAbMode({ ...abMode, phase: 'A' });
    a.currentTime = seg.start;
    setCurrentTime(seg.start);
    a.play().catch(() => setIsPlaying(false));
  }, [track, abMode]);

  const stopAb = useCallback(() => {
    const a = audioRef.current;
    if (a) a.pause();
    setAbMode(null);
    setAbLoop(false);
    abPhaseRef.current = 'A';
  }, []);

  const toggleAbLoop = useCallback(() => {
    if (abLoop) {
      setAbLoop(false);
    } else {
      setAbLoop(true);
      if (abMode && abPhaseRef.current === 'done') {
        replayAb();
      }
    }
  }, [abLoop, abMode, replayAb]);

  const albumUrl = index?.album.sourceUrl ?? 'https://www.youtube.com/watch?v=l2_6FqiNfdU';

  let mainContent: ReactNode = null;
  if (error && !track) {
    mainContent = (
      <div className="error-note">
        <h2>Analysis unavailable</h2>
        <p>{error}</p>
        <p className="small-note">
          Run <code>npm run analyze</code> after fetching the audio clips to generate the data files.
        </p>
      </div>
    );
  } else if (loadingTrack || !track) {
    mainContent = <LoadingNote label="Loading analysis…" />;
  } else {
    const b = track.beat;
    const p = track.pitch;
    const t = track.tonal;
    const f = track.formants;
    const q = track.quality;

    const effectiveView: TimeView = viewRange ?? { start: 0, end: track.duration };
    const markers: TimeMarker[] | undefined = abMode
      ? [
          { time: abMode.a, label: 'A' },
          { time: abMode.b, label: 'B' },
        ]
      : undefined;
    const interaction: ChartInteraction = {
      view: effectiveView,
      selection,
      onSelectRange: handleSelectRange,
      markers,
    };

    const beatBadge = b.stable
      ? `Pulse confidence ${pct(b.confidence)}`
      : `Weak / ambiguous pulse · ${pct(b.confidence)}`;
    const beatTone: BadgeTone = b.stable ? 'good' : 'warn';

    const pitchBadge = `Pitch candidates · ${p.meanVoices.toFixed(1)} / frame`;
    const pitchTone: BadgeTone = p.coverage < 0.5 ? 'warn' : 'neutral';

    const tonalBadge =
      t.confidence >= 0.55
        ? `Clear tonal focus · ${pct(t.confidence)}`
        : t.confidence >= 0.35
          ? `Moderate tonal focus · ${pct(t.confidence)}`
          : `Weak tonal focus · ${pct(t.confidence)}`;
    const tonalTone: BadgeTone = t.confidence >= 0.55 ? 'good' : t.confidence >= 0.35 ? 'neutral' : 'warn';

    const formantBadge =
      f.reliableFraction < 0.3
        ? `Sparse formants · ${pct(f.reliableFraction)} frames`
        : `${pct(f.reliableFraction)} reliable formant frames`;
    const formantTone: BadgeTone = f.reliableFraction < 0.3 ? 'warn' : f.reliableFraction >= 0.75 ? 'good' : 'neutral';

    const qualityBadge =
      q.hnrMedian == null || q.hnrCoverage < 0.3
        ? `Sparse HNR · ${pct(q.hnrCoverage)} coverage`
        : `HNR median ${q.hnrMedian} dB · ${pct(q.hnrCoverage)} coverage`;
    const qualityTone: BadgeTone = q.hnrMedian == null || q.hnrCoverage < 0.3 ? 'warn' : 'neutral';

    const tuningSign = t.tuningCents >= 0 ? '+' : '';
    const topCandidates = t.candidates.map((c) => `${c.name} (${c.score.toFixed(2)})`).join(' · ');
    const quarterText = t.quarterCenters.map((qq) => qq?.name ?? '—').join(' · ');

    const regionSummary = selection ? summarizeRegion(track, selection) : null;
    const abSegA = abMode ? segmentAround(abMode.a, track.duration) : null;
    const abSegB = abMode ? segmentAround(abMode.b, track.duration) : null;
    const abSim = abMode ? ssmSimilarity(track, abMode.a, abMode.b) : null;

    mainContent = (
      <>
        <TrackHeader track={track} albumUrl={albumUrl} selectedCount={index?.tracks.length ?? 10} />

        <section className="workbench" aria-label="Analysis workbench">
          <div className="workbench-head">
            <span className="wb-title">Analysis workbench</span>
            <span className="wb-hint">
              Drag across any chart to select a region and compare its pitch, chroma, formants and
              timbre · click a cell in the self-similarity matrix to audition an A↔B pair · zoom and
              pan to inspect long clips.
            </span>
          </div>

          {viewRange && (
            <div className="workbench-panel view">
              <div className="wb-panel-head">
                <span className="wb-kicker">Zoomed view</span>
                <strong>
                  {formatTimePrecise(viewRange.start)}–{formatTimePrecise(viewRange.end)}
                </strong>
                <span>{Math.round((viewRange.end - viewRange.start) * 10) / 10}s window</span>
              </div>
              <div className="wb-buttons">
                <button
                  type="button"
                  onClick={() => panView(-1)}
                  disabled={viewRange.start <= 0.001}
                >
                  ← Pan back
                </button>
                <button
                  type="button"
                  onClick={() => panView(1)}
                  disabled={viewRange.end >= track.duration - 0.001}
                >
                  Pan forward →
                </button>
                <button type="button" onClick={() => setViewRange(null)}>
                  Reset zoom
                </button>
              </div>
            </div>
          )}

          {selection && regionSummary && (
            <div className="workbench-panel selection">
              <div className="wb-panel-head">
                <span className="wb-kicker">Selected region</span>
                <strong>
                  {formatTimePrecise(selection.start)}–{formatTimePrecise(selection.end)}
                </strong>
                <span>{regionSummary.span.toFixed(1)}s</span>
              </div>
              <div className="wb-stats">
                <span>
                  <em>f0 candidates</em>{' '}
                  {regionSummary.mpMeanVoices > 0
                    ? `${regionSummary.mpMeanVoices.toFixed(1)} / frame · ${pct(regionSummary.mpMultiPct)} ≥ 2`
                    : '—'}
                </span>
                <span>
                  <em>pitch-class peak</em> {regionSummary.topPc}
                </span>
                <span>
                  <em>HNR</em>{' '}
                  {regionSummary.medHnr != null ? `${Math.round(regionSummary.medHnr)} dB` : '—'}
                </span>
                <span>
                  <em>centroid</em>{' '}
                  {regionSummary.medCentroid != null
                    ? `${Math.round(regionSummary.medCentroid)} Hz`
                    : '—'}
                </span>
                <span>
                  <em>formants</em>{' '}
                  {regionSummary.medF1 != null
                    ? `F1 ${Math.round(regionSummary.medF1)} / F2 ${Math.round(regionSummary.medF2!)} Hz`
                    : '—'}
                </span>
              </div>
              <div className="wb-buttons">
                <button type="button" onClick={zoomToSelection}>
                  Zoom to region
                </button>
                <button
                  type="button"
                  className={loopSelection ? 'active' : ''}
                  onClick={() => {
                    const next = !loopSelection;
                    setLoopSelection(next);
                    if (next) {
                      const a = audioRef.current;
                      if (a && (a.currentTime < selection.start || a.currentTime >= selection.end - 0.03)) {
                        seekRaw(selection.start);
                      }
                    }
                  }}
                >
                  {loopSelection ? 'Looping region' : 'Loop region'}
                </button>
                <button type="button" onClick={clearSelection}>
                  Clear selection
                </button>
              </div>
            </div>
          )}

          {abMode && abSegA && abSegB && abSim != null && (
            <div className="workbench-panel ab">
              <div className="wb-panel-head">
                <span className="wb-kicker">A/B audition</span>
                <strong>
                  A {formatTimePrecise(abMode.a)} ↔ B {formatTimePrecise(abMode.b)}
                </strong>
                <span className="wb-sim">similarity {abSim.toFixed(2)}</span>
                <span className={`ab-phase phase-${abMode.phase}`}>
                  {abMode.phase === 'done'
                    ? 'finished'
                    : `playing ${abMode.phase} · ${Math.round(abSegA.end - abSegA.start)}s excerpts`}
                </span>
              </div>
              <div className="wb-stats">
                <span>
                  <em>A excerpt</em> {formatTimePrecise(abSegA.start)}–{formatTimePrecise(abSegA.end)}
                </span>
                <span>
                  <em>B excerpt</em> {formatTimePrecise(abSegB.start)}–{formatTimePrecise(abSegB.end)}
                </span>
              </div>
              <div className="wb-buttons">
                <button type="button" onClick={replayAb}>
                  Replay A→B
                </button>
                <button
                  type="button"
                  className={abLoop ? 'active' : ''}
                  onClick={toggleAbLoop}
                >
                  {abLoop ? 'Looping A/B' : 'Loop A/B'}
                </button>
                <button type="button" onClick={stopAb}>
                  Clear A/B
                </button>
              </div>
            </div>
          )}
        </section>

        <Figure
          number={1}
          title="Beat & tempo tracking"
          badge={beatBadge}
          tone={beatTone}
          caption={
            <>
              Waveform silhouette with the onset-strength envelope in amber and detected beat
              markers. Tempo estimate: <strong>{b.bpm} BPM</strong>, pulse clarity {pct(b.confidence)}
              .{' '}
              {b.stable
                ? 'The onset envelope has a coherent periodic component, so the tentative grid is a reasonable reading aid.'
                : 'The onset envelope is weakly periodic (or the music is free-rhythm / speech-like), so the dashed grid is only a tentative suggestion, not a claim about a steady beat.'}
            </>
          }
          diagnostics={[
            {
              label: 'Tempo estimators',
              value: b.estimators.map((e) => `${e.name} ${e.bpm}`).join(' · ') + ' BPM',
            },
            {
              label: 'Estimator agreement',
              value: pct(b.estimatorAgreement),
              warn: b.estimatorAgreement < 0.5,
            },
            {
              label: 'Tempogram candidates',
              value: b.tempoCandidates.map((c) => `${c.bpm}`).join(' · ') + ' BPM',
            },
            {
              label: 'Events',
              value: `${b.beatTimes.length} beat markers · ${b.onsetTimes.length} onsets`,
            },
          ]}
          method="Method: spectral-flux onset strength; dynamic-programming beat tracking; pulse clarity from normalized onset-envelope autocorrelation over 50–220 BPM. Multi-estimator check compares DP tracking, PLP pulse tracking and autocorrelation, allowing metrical half/double relationships."
        >
          <BeatChart
            beat={b}
            waveform={track.waveform}
            duration={track.duration}
            currentTime={currentTime}
            onSeek={seek}
            interaction={interaction}
          />
        </Figure>

        <Figure
          number={2}
          title="Pitch tracking"
          badge={pitchBadge}
          tone={pitchTone}
          caption={
            <>
              Multi-pitch view: the background maps harmonic pitch salience on a log-frequency
              axis, and overlaid lines connect concurrent fundamental candidates (Essentia
              MultiPitchKlapuri) through time. On average{' '}
              <strong>{p.meanVoices.toFixed(1)}</strong> candidates are detected per frame;{' '}
              {pct(p.multiVoiceFraction)} of frames contain two or more. This can show overlapping
              voices or partials at once, though octave/harmonic duplicates and non-12-TET tuning
              remain interpretive caveats.
            </>
          }
          diagnostics={[
            { label: 'Multi-pitch method', value: 'Klapuri harmonic summation' },
            {
              label: 'Mean / max f0 candidates',
              value: `${p.meanVoices.toFixed(1)} / ${p.maxVoices}`,
            },
            {
              label: 'Frames with ≥ 2 f0s',
              value: pct(p.multiVoiceFraction),
              warn: p.multiVoiceFraction < 0.15,
            },
            {
              label: 'Multi-pitch coverage',
              value: pct(p.coverage),
              warn: p.coverage < 0.5,
            },
            {
              label: 'Spectral peaks / frame',
              value: `${p.spectralPeaksPerFrame} median · ${p.spectralPeaksP90} p90`,
            },
          ]}
          method={`Method: Essentia MultiPitchKlapuri (2048-sample frame, 1024 hop at 44.1 kHz, 80–1200 Hz, 8 harmonics) estimates concurrent f0 candidates per frame. Background salience uses Essentia PitchSalienceFunction mapped to ${p.binsPerOctave} bins/octave (${Math.round(1200 / p.binsPerOctave)}-cent bins), lightly smoothed in time, downsampled to up to 480 time bins and scaled against a global high percentile rather than per frame. Overlaid lines link detections within 70 cents across adjacent frames. Estimates are exploratory: octave/harmonic duplicates and non-12-TET pitch are not resolved reliably.`}
        >
          <div>
            <div className="mini-label">
              Multi-pitch salience · overlaid f0 candidates · hover for detected pitches
            </div>
            <MultiPitchChart
              pitch={p}
              duration={track.duration}
              currentTime={currentTime}
              onSeek={seek}
              interaction={interaction}
            />
          </div>
        </Figure>

        <Figure
          number={3}
          title="Tonal center estimation"
          badge={tonalBadge}
          tone={tonalTone}
          caption={
            <>
              Estimated pitch-class center: <strong>≈ {t.centerName}</strong> (confidence{' '}
              {pct(t.confidence)}), derived from the long-term pitch-class distribution. Tuning
              reference: {tuningSign}
              {t.tuningCents} cents relative to 12-TET A4 = 440 Hz. Candidate pitch classes:{' '}
              {topCandidates}. These are approximate pitch-class references, deliberately avoiding
              Western key or mode labels for music that may not use them.
            </>
          }
          diagnostics={[
            {
              label: 'Quarter stability',
              value: `${pct(t.stability)} · ${quarterText}`,
              warn: t.stability < 0.5,
            },
            {
              label: 'CENS ↔ CQT center',
              value: `${t.alternativeCenterName} · ${t.profileAgreement >= 0.5 ? 'agree' : 'disagree'}`,
              warn: t.profileAgreement < 0.5,
            },
            { label: 'Profile correlation', value: t.profileCorrelation.toFixed(2) },
            { label: 'Circular concentration', value: t.concentration.toFixed(2) },
          ]}
          method="Method: CENS chroma averaged over the clip; rotated Krumhansl–Schmuckler pitch-class correlation used only to order candidate pitch-class centers. Confidence combines fit, margin over runner-up, four-quarter stability and agreement with an independent CQT chroma profile. The time heatmap uses lightly smoothed CQT chroma at up to 480 frames per clip so local pitch-class movement is visible without frame-to-frame flicker. No key/mode labels are forced."
        >
          <div className="tonal-grid">
            <div className="rose-col">
              <PitchClassRose tonal={t} />
              <div className="candidate-chips">
                {t.candidates.map((c) => (
                  <span
                    key={c.pc}
                    className={c.pc === t.centerPc ? 'chip active' : 'chip'}
                  >
                    {c.name} <small>{c.score.toFixed(2)}</small>
                  </span>
                ))}
              </div>
            </div>
            <div className="chroma-col">
              <div className="mini-label">Pitch-class trajectories · fine-resolution CQT chroma</div>
              <ChromaHeatmap
                tonal={t}
                duration={track.duration}
                currentTime={currentTime}
                onSeek={seek}
                interaction={interaction}
              />
            </div>
          </div>
        </Figure>

        <Figure
          number={4}
          title="Self-similarity matrix"
          badge={`${track.ssm.n} × ${track.ssm.n} frames`}
          tone="neutral"
          caption={
            <>
              Time–time similarity matrix: darker cells indicate moments with similar chroma and
              timbre. Recurring phrases or textures appear as dark off-diagonal blocks or stripes;
              pale regions mark contrasts. Click a cell to audition the two moments as an A↔B
              comparison, drag to select a region, or hover to read time and similarity. The
              checkerboard novelty strip below summarises change-point emphasis.
            </>
          }
          method="Method: CENS chroma (12 dims) + MFCC (13 dims) averaged into 120 frames, z-scored per dimension, L2-normalized and compared by cosine similarity; novelty from a Gaussian checkerboard kernel along the diagonal. The matrix is cropped to the active zoom window."
        >
          <SsmChart
            ssm={track.ssm}
            duration={track.duration}
            currentTime={currentTime}
            onSeek={seek}
            interaction={interaction}
            onGridClick={auditionPair}
          />
          <div className="novelty-block">
            <div className="mini-label">Structure novelty (from checkerboard kernel)</div>
            <NoveltyChart
              ssm={track.ssm}
              duration={track.duration}
              currentTime={currentTime}
              onSeek={seek}
              interaction={interaction}
            />
          </div>
        </Figure>

        <Figure
          number={5}
          title="Formants & vowel space"
          badge={formantBadge}
          tone={formantTone}
          caption={
            <>
              F1–F2 scatter over voiced frames, colored from start (teal) to end (rust), paired with
              F1 and F2 trajectories over time. Median estimates: F1{' '}
              <strong>{f.f1Median ?? '—'} Hz</strong>, F2 <strong>{f.f2Median ?? '—'} Hz</strong>.
              Formants reflect vocal-tract resonances and vowel openness/frontness; reliability is
              lower for noisy or multi-singer field recordings, and the spread diagnostics below
              show how stable the estimates are. In the scatter, hover a point for its time and
              F1/F2 values, click it to seek, and drag-select or zoom to emphasize a time window.
            </>
          }
          diagnostics={[
            {
              label: 'Reliable formant frames',
              value: `${f.validFrames}/${f.totalFrames} (${pct(f.reliableFraction)})`,
              warn: f.reliableFraction < 0.3,
            },
            { label: 'F1 spread (MAD)', value: `${f.f1Mad ?? '—'} Hz` },
            { label: 'F2 spread (MAD)', value: `${f.f2Mad ?? '—'} Hz` },
          ]}
          method="Method: Praat Burg formant estimation (max 5 formants, ceiling 5500 Hz, 25 ms window); plotted points filtered to plausible vocal ranges (F1 180–1200 Hz, F2 500–3200 Hz) and downsampled for display. Reliability fraction = valid frames / sampled frames; MAD = median absolute deviation."
        >
          <div className="formant-grid">
            <div>
              <div className="mini-label">Vowel-space scatter · hover / click a point</div>
              <FormantScatter
                formants={f}
                duration={track.duration}
                currentTime={currentTime}
                onSeek={seek}
                interaction={interaction}
              />
            </div>
            <div>
              <div className="mini-label">Formant trajectories over time</div>
              <FormantTrack
                formants={f}
                duration={track.duration}
                currentTime={currentTime}
                onSeek={seek}
                interaction={interaction}
              />
            </div>
          </div>
        </Figure>

        <Figure
          number={6}
          title="Voice quality & timbre"
          badge={qualityBadge}
          tone={qualityTone}
          caption={
            <>
              Two timelines on a shared time axis: harmonics-to-noise ratio (HNR, top, teal) and
              spectral centroid (bottom, amber). Median HNR{' '}
              <strong>{q.hnrMedian ?? '—'} dB</strong>, spectral centroid{' '}
              <strong>{Math.round(q.centroidMedian)} Hz</strong>, spectral flatness{' '}
              <strong>{q.flatnessMedian}</strong>. Higher HNR suggests clearer periodic phonation;
              higher centroid or flatness suggests a brighter or noisier vocal timbre.
            </>
          }
          diagnostics={[
            {
              label: 'HNR coverage',
              value: pct(q.hnrCoverage),
              warn: q.hnrCoverage < 0.3,
            },
            { label: 'Median HNR', value: q.hnrMedian == null ? '—' : `${q.hnrMedian} dB` },
            { label: 'Median centroid', value: `${Math.round(q.centroidMedian)} Hz` },
            { label: 'Spectral flatness', value: String(q.flatnessMedian) },
          ]}
          method="Method: Praat harmonicity (HNR, 20 ms time step) and librosa spectral centroid / spectral flatness (hop 1024 at 22.05 kHz), sampled on a common 160-point timeline. Gaps are unvoiced or unreliable frames; HNR coverage reports the fraction of valid frames."
        >
          <QualityChart
            quality={q}
            duration={track.duration}
            currentTime={currentTime}
            onSeek={seek}
            interaction={interaction}
          />
        </Figure>
      </>
    );
  }

  return (
    <div className="app-shell">
      <header className="masthead">
        <div className="masthead-rule">
          <span>Analytical Listening Atlas</span>
          <span>Prototype · 2026</span>
        </div>
        <div className="masthead-main">
          <div>
            <p className="eyebrow">Album listening companion</p>
            <h1>Les Voix du Monde</h1>
            <p className="subtitle">
              Une anthologie des expressions vocales · <em>Voices of the World</em>
            </p>
          </div>
          <p className="abstract">
            Ten vocal recordings from the 1996 <em>Le Chant du Monde</em> anthology, split from the
            album video at its published track timestamps and read through signal analysis. Each
            plate pairs a recording with visual estimates of pulse, pitch, tonal focus, recurrence,
            and vocal timbre, with multi-estimator diagnostics that make uncertainty visible.
            Estimates are exploratory readings of complex recordings—not definitive transcriptions
            or claims about how a tradition “should” sound.
          </p>
        </div>
        <div className="masthead-meta">
          <span>Le Chant du Monde · 1996</span>
          <span>
            {index?.tracks.length ?? 10} of {album?.trackCount ?? 105} pieces selected
          </span>
          <a href={albumUrl} target="_blank" rel="noreferrer">
            Album video source ↗
          </a>
        </div>
      </header>

      <div className="layout">
        <aside className="sidebar" aria-label="Track index">
          <div className="sidebar-head">
            <span className="sidebar-label">Selected pieces</span>
            <span className="sidebar-count">{index?.tracks.length ?? '—'}</span>
          </div>
          <ol className="track-list">
            {index?.tracks.map((tr) => (
              <li key={tr.id}>
                <button
                  type="button"
                  className={`track-button ${selectedId === tr.id ? 'active' : ''}`}
                  onClick={() => void selectTrack(tr.id)}
                  aria-current={selectedId === tr.id ? 'true' : undefined}
                >
                  <span className="track-num">{String(tr.num).padStart(2, '0')}</span>
                  <span className="track-text">
                    <span className="track-title">{tr.title}</span>
                    <span className="track-meta">
                      {tr.region} · {formatTime(tr.duration)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ol>

          {album && (
            <details className="album-index">
              <summary>
                Full album tracklist <span>({album.trackCount})</span>
              </summary>
              <p className="small-note">
                Timestamps from the video description. Only the ten highlighted entries have
                analyses in this prototype.
              </p>
              <div className="album-scroll">
                <ol>
                  {album.tracks.map((e) => (
                    <li key={e.index} className={e.selectedId ? 'is-selected' : ''}>
                      {e.selectedId ? (
                        <button
                          type="button"
                          className="album-entry"
                          onClick={() => {
                            if (e.selectedId) void selectTrack(e.selectedId);
                          }}
                        >
                          <span className="album-ts">{e.timestamp}</span>
                          <span>{e.label}</span>
                        </button>
                      ) : (
                        <span className="album-entry disabled">
                          <span className="album-ts">{e.timestamp}</span>
                          <span>{e.label}</span>
                        </span>
                      )}
                    </li>
                  ))}
                </ol>
              </div>
            </details>
          )}

          <div className="sidebar-note">
            <p>
              <strong>How to read this.</strong> Click any chart to seek; drag across a chart or
              waveform to select and compare a region; click an SSM cell to audition two moments.
              Amber lines mark estimates and are shown with multi-estimator diagnostics. A weak
              pulse or tonal focus is a result, not a failure.
            </p>
          </div>
        </aside>

        <main className="main-column">{mainContent}</main>
      </div>

      <footer className="colophon">
        <p>
          {index?.album.methodNotes ??
            'Analyses computed from audio split at the track timestamps in the album video description. Estimates are exploratory.'}
        </p>
        <p>
          Built as a rapid prototype with React, Canvas, librosa and Praat (parselmouth). Audio
          clips are derived from the linked YouTube upload for local research/demo use; analyses
          are regenerated by the Python pipeline in <code>scripts/</code>.
        </p>
      </footer>

      <audio
        ref={audioRef}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          if (track) setCurrentTime(track.duration);
        }}
        onTimeUpdate={(e) => {
          const a = e.currentTarget;
          if (!isPlaying) setCurrentTime(a.currentTime);
        }}
      />

      <div className={`player-dock ${track ? 'visible' : 'hidden'}`} aria-hidden={!track}>
        {track && (
          <div className="player-inner">
            <div className="player-controls">
              <button
                type="button"
                className="icon-btn"
                onClick={() => stepTrack(-1)}
                aria-label="Previous selected track"
              >
                <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
                  <path d="M6 5h2v14H6zM19 5v14L9 12z" fill="currentColor" />
                </svg>
              </button>
              <button
                type="button"
                className="play-btn"
                onClick={togglePlay}
                aria-label={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? (
                  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                    <path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                    <path d="M8 5v14l11-7z" fill="currentColor" />
                  </svg>
                )}
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => stepTrack(1)}
                aria-label="Next selected track"
              >
                <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
                  <path d="M16 5h2v14h-2zM5 5l10 7-10 7z" fill="currentColor" />
                </svg>
              </button>
            </div>
            <div className="player-meta">
              <span className="player-kicker">
                Now listening · {String(track.num).padStart(2, '0')} · {track.region}
              </span>
              <span className="player-title">{track.title}</span>
            </div>
            <div className="player-scrub">
              <PlayerWaveform
                waveform={track.waveform}
                beats={track.beat}
                duration={track.duration}
                currentTime={currentTime}
                onSeek={seek}
                onSelectRange={handleSelectRange}
                selection={selection}
                view={viewRange}
                markers={
                  abMode
                    ? [
                        { time: abMode.a, label: 'A' },
                        { time: abMode.b, label: 'B' },
                      ]
                    : undefined
                }
              />
              <div className="player-times">
                <span>{formatTimePrecise(currentTime)}</span>
                <span>{formatTime(track.duration)}</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
