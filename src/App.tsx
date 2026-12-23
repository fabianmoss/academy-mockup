import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import {
  BeatChart,
  ChromaHeatmap,
  NOTE_NAMES,
  MultiPitchChart,
  PitchClassRose,
  QualityChart,
  SsmChart,
  NoveltyChart,
  formatTime,
  formatTimePrecise,
} from './charts';
import type { ChartInteraction, TimeMarker, TimeView } from './charts';
import type { IndexData, TrackData } from './types';
import { assetUrl, clamp, median } from './utils';
import { loadYouTubeApi } from './youtube';
import type { YouTubePlayer } from './youtube';
import { AnnotationBrowser } from './components/AnnotationBrowser';
import { Colophon } from './components/Colophon';
import { Figure, FigureTabs } from './components/FigurePanel';
import type { BadgeTone, FigureTab } from './components/FigurePanel';
import { ItemMetadataPanel } from './components/ItemMetadataPanel';
import { MethodsDrawer } from './components/MethodsDrawer';
import { PlayerDock } from './components/PlayerDock';
import { RepositoryOverview } from './components/RepositoryOverview';
import { TrackHeader } from './components/TrackHeader';
import { TrackSidebar } from './components/TrackSidebar';

type ABPhase = 'A' | 'B' | 'done';

function pct(v: number): string {
  return `${Math.round(v * 100)}%`;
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

  return {
    span: end - start,
    mpMeanVoices: mpTotal ? mpFrames / mpTotal : 0,
    mpMultiPct: mpTotal ? mpFramesWithTwo / mpTotal : 0,
    topPc: NOTE_NAMES[topPc],
    medHnr: median(hnrs),
    medCentroid: median(centroids),
  };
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
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [track, setTrack] = useState<TrackData | null>(null);
  const [loadingTrack, setLoadingTrack] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [videoReady, setVideoReady] = useState(false);

  // playback-linked analysis state
  const [selection, setSelection] = useState<TimeView | null>(null);
  const [viewRange, setViewRange] = useState<TimeView | null>(null);
  const [loopSelection, setLoopSelection] = useState(false);
  const [abMode, setAbMode] = useState<{ a: number; b: number; phase: ABPhase } | null>(null);
  const [abLoop, setAbLoop] = useState(false);
  const [activeFigure, setActiveFigure] = useState(1);
  const [view, setView] = useState<'overview' | 'item'>('overview');
  const [methodsOpen, setMethodsOpen] = useState(false);

  const audioRef = useRef<HTMLAudioElement>(null);
  const videoMountRef = useRef<HTMLDivElement>(null);
  const ytPlayerRef = useRef<YouTubePlayer | null>(null);
  const ytReadyRef = useRef(false);
  const trackRef = useRef<TrackData | null>(null);
  const cacheRef = useRef<Map<string, TrackData>>(new Map());
  const requestSeq = useRef(0);
  const abPhaseRef = useRef<ABPhase>('A');
  trackRef.current = track;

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

  const readMediaTime = useCallback((): number | null => {
    const tr = trackRef.current;
    if (!tr) return null;
    if (tr.video) {
      const p = ytPlayerRef.current;
      if (!p || !ytReadyRef.current) return null;
      return clamp(p.getCurrentTime() - tr.albumStart, 0, tr.duration);
    }
    const a = audioRef.current;
    return a ? a.currentTime : null;
  }, []);

  const writeMediaTime = useCallback((t: number, allowSeekAhead = true) => {
    const tr = trackRef.current;
    if (!tr) return;
    const clamped = clamp(t, 0, tr.duration);
    if (tr.video) {
      const p = ytPlayerRef.current;
      if (p && ytReadyRef.current) p.seekTo(tr.albumStart + clamped, allowSeekAhead);
    } else {
      const a = audioRef.current;
      if (a) a.currentTime = clamped;
    }
    setCurrentTime(clamped);
  }, []);

  const playMedia = useCallback(() => {
    const tr = trackRef.current;
    if (!tr) return;
    if (tr.video) {
      const p = ytPlayerRef.current;
      if (p && ytReadyRef.current) p.playVideo();
    } else {
      audioRef.current?.play().catch(() => setIsPlaying(false));
    }
  }, []);

  const pauseMedia = useCallback(() => {
    const tr = trackRef.current;
    if (!tr) return;
    if (tr.video) ytPlayerRef.current?.pauseVideo();
    else audioRef.current?.pause();
  }, []);

  const mediaIsPaused = useCallback(() => {
    const tr = trackRef.current;
    if (!tr) return true;
    if (tr.video) {
      const p = ytPlayerRef.current;
      if (!p || !ytReadyRef.current) return true;
      return p.getPlayerState() !== 1;
    }
    const a = audioRef.current;
    return a ? a.paused : true;
  }, []);

  const resetWorkbench = useCallback(() => {
    setSelection(null);
    setViewRange(null);
    setLoopSelection(false);
    setAbMode(null);
    setAbLoop(false);
    abPhaseRef.current = 'A';
  }, []);

  // Load repository index
  useEffect(() => {
    let cancelled = false;
    fetch(assetUrl('data/index.json'))
      .then((r) => {
        if (!r.ok) throw new Error('Could not load index');
        return r.json() as Promise<IndexData>;
      })
      .then((idx) => {
        if (!cancelled) setIndex(idx);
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
      ytPlayerRef.current?.pauseVideo();
      resetWorkbench();
      setView('item');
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

  const showOverview = useCallback(() => {
    audioRef.current?.pause();
    ytPlayerRef.current?.pauseVideo();
    resetWorkbench();
    setView('overview');
    setSelectedId(null);
    setTrack(null);
    setLoadingTrack(false);
    setError(null);
    setCurrentTime(0);
    setIsPlaying(false);
  }, [resetWorkbench]);

  // Attach audio source when track changes
  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    if (!track || track.video) {
      a.pause();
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
  }, [track?.id, track?.video]);

  // Mount the embedded YouTube player for video items
  useEffect(() => {
    const currentTrack = track;
    const video = currentTrack?.video;
    setVideoReady(false);
    ytReadyRef.current = false;
    ytPlayerRef.current = null;
    if (!currentTrack || !video || video.provider !== 'youtube') return;
    const mount = videoMountRef.current;
    if (!mount) return;
    let cancelled = false;
    let player: YouTubePlayer | null = null;

    loadYouTubeApi()
      .then((YT) => {
        if (cancelled || !videoMountRef.current) return;
        const host = document.createElement('div');
        host.className = 'video-embed-host';
        videoMountRef.current.appendChild(host);
        player = new YT.Player(host, {
          videoId: video.videoId,
          width: '100%',
          height: '100%',
          playerVars: {
            start: Math.floor(currentTrack.albumStart),
            end: Math.ceil(currentTrack.albumEnd),
            controls: 0,
            disablekb: 1,
            enablejsapi: 1,
            fs: 0,
            modestbranding: 1,
            playsinline: 1,
            rel: 0,
            origin: window.location.origin,
          },
          events: {
            onReady: (event) => {
              if (cancelled) return;
              ytPlayerRef.current = event.target;
              ytReadyRef.current = true;
              setVideoReady(true);
              event.target.seekTo(currentTrack.albumStart, true);
              event.target.pauseVideo();
            },
            onStateChange: (event) => {
              if (cancelled) return;
              if (event.data === 1) {
                setIsPlaying(true);
              } else if (event.data === 2 || event.data === 0) {
                setIsPlaying(false);
                if (event.data === 0) setCurrentTime(currentTrack.duration);
              }
            },
          },
        });
      })
      .catch(() => {
        if (!cancelled) setError('Could not load the embedded YouTube video player');
      });

    return () => {
      cancelled = true;
      ytReadyRef.current = false;
      ytPlayerRef.current = null;
      try {
        player?.destroy();
      } catch {
        // ignore teardown errors from the IFrame API
      }
      if (videoMountRef.current) videoMountRef.current.innerHTML = '';
      setVideoReady(false);
    };
  }, [track?.id, track?.video, track?.albumStart, track?.albumEnd, track?.duration]);

  // Smooth-ish playhead updates while playing (about 20 fps), plus loop / A-B enforcement
  useEffect(() => {
    if (!isPlaying) return;
    let raf = 0;
    let last = 0;
    const tick = (ts: number) => {
      const pb = playbackRef.current;
      let t = readMediaTime();
      if (t != null) {
        if (pb.abMode && pb.abMode.phase !== 'done') {
          const aSeg = segmentAround(pb.abMode.a, pb.duration);
          const bSeg = segmentAround(pb.abMode.b, pb.duration);
          if (abPhaseRef.current === 'A' && t >= aSeg.end - 0.03) {
            abPhaseRef.current = 'B';
            setAbMode((prev) => (prev ? { ...prev, phase: 'B' } : prev));
            writeMediaTime(bSeg.start);
            t = bSeg.start;
          } else if (abPhaseRef.current === 'B' && t >= bSeg.end - 0.03) {
            if (pb.abLoop) {
              abPhaseRef.current = 'A';
              setAbMode((prev) => (prev ? { ...prev, phase: 'A' } : prev));
              writeMediaTime(aSeg.start);
              t = aSeg.start;
            } else {
              abPhaseRef.current = 'done';
              setAbMode((prev) => (prev ? { ...prev, phase: 'done' } : prev));
              pauseMedia();
              setIsPlaying(false);
              writeMediaTime(bSeg.end);
              t = bSeg.end;
            }
          }
        } else if (pb.loopSelection && pb.selection) {
          if (t >= pb.selection.end - 0.025) {
            writeMediaTime(pb.selection.start);
            t = pb.selection.start;
          }
        }
        if (t >= pb.duration - 0.03) {
          pauseMedia();
          setIsPlaying(false);
          t = pb.duration;
          setCurrentTime(t);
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
  }, [isPlaying, readMediaTime, writeMediaTime, pauseMedia]);

  const seekRaw = useCallback(
    (t: number) => {
      if (!trackRef.current) return;
      writeMediaTime(t, true);
    },
    [writeMediaTime]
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
    const tr = trackRef.current;
    if (!tr) return;
    if (mediaIsPaused()) {
      if (abMode && abPhaseRef.current === 'done') {
        const seg = segmentAround(abMode.a, tr.duration);
        abPhaseRef.current = 'A';
        setAbMode({ ...abMode, phase: 'A' });
        writeMediaTime(seg.start);
      } else if (loopSelection && selection) {
        const t = readMediaTime() ?? 0;
        if (t < selection.start || t >= selection.end - 0.03) {
          writeMediaTime(selection.start);
        }
      } else if (tr.video) {
        const t = readMediaTime();
        if (t != null && t >= tr.duration - 0.1) writeMediaTime(0);
      }
      playMedia();
    } else {
      pauseMedia();
    }
  }, [
    mediaIsPaused,
    abMode,
    loopSelection,
    selection,
    readMediaTime,
    writeMediaTime,
    playMedia,
    pauseMedia,
  ]);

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
      const tr = trackRef.current;
      if (!tr) return;
      const aTime = clamp(Math.min(tx, ty), 0, tr.duration);
      const bTime = clamp(Math.max(tx, ty), 0, tr.duration);
      setSelection(null);
      setLoopSelection(false);
      setAbLoop(false);
      abPhaseRef.current = 'A';
      setAbMode({ a: aTime, b: bTime, phase: 'A' });
      const seg = segmentAround(aTime, tr.duration);
      writeMediaTime(seg.start, true);
      playMedia();
    },
    [writeMediaTime, playMedia]
  );

  const replayAb = useCallback(() => {
    const tr = trackRef.current;
    if (!tr || !abMode) return;
    const seg = segmentAround(abMode.a, tr.duration);
    abPhaseRef.current = 'A';
    setAbMode({ ...abMode, phase: 'A' });
    writeMediaTime(seg.start, true);
    playMedia();
  }, [abMode, writeMediaTime, playMedia]);

  const stopAb = useCallback(() => {
    pauseMedia();
    setAbMode(null);
    setAbLoop(false);
    abPhaseRef.current = 'A';
  }, [pauseMedia]);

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
  const annotationMarkers: TimeMarker[] = (track?.video?.annotations ?? []).map((ann, i) => ({
    time: ann.start,
    label: String(i + 1),
    title: `${formatTime(ann.start)} · ${ann.label}`,
    variant: 'annotation',
  }));

  let mainContent: ReactNode = null;
  if (view === 'overview') {
    if (index) {
      mainContent = (
        <RepositoryOverview
          tracks={index.tracks}
          mcus={index.mcus ?? []}
          onSelect={(id) => void selectTrack(id)}
        />
      );
    } else if (error) {
      mainContent = (
        <div className="error-note">
          <h2>Repository unavailable</h2>
          <p>{error}</p>
        </div>
      );
    } else {
      mainContent = <LoadingNote label="Loading repository…" />;
    }
  } else if (error && !track) {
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
    const q = track.quality;

    const effectiveView: TimeView = viewRange ?? { start: 0, end: track.duration };
    const annotations = track.video?.annotations ?? [];
    const activeAnnotation =
      annotations.find(
        (ann) => currentTime >= ann.start && currentTime <= (ann.end ?? ann.start + 8),
      ) ?? null;
    const markers: TimeMarker[] | undefined =
      abMode || annotationMarkers.length
        ? [
            ...(abMode
              ? [
                  { time: abMode.a, label: 'A' },
                  { time: abMode.b, label: 'B' },
                ]
              : []),
            ...annotationMarkers,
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
    const figureTabs: FigureTab[] = [
      { number: 1, title: 'Beat & tempo tracking' },
      { number: 2, title: 'Pitch tracking' },
      { number: 3, title: 'Tonal center estimation' },
      { number: 4, title: 'Self-similarity matrix' },
      { number: 5, title: 'Voice quality & timbre' },
    ];

    mainContent = (
      <>
        <TrackHeader track={track} albumUrl={albumUrl} />
        <ItemMetadataPanel track={track} />

        {track.video && track.video.provider === 'youtube' && (
          <section className="video-stage" aria-label="Embedded source video">
            <div className={`video-layout ${annotations.length > 0 ? 'has-annotations' : ''}`}>
              <div className="video-frame">
                <div ref={videoMountRef} className="video-embed" />
                <button
                  type="button"
                  className={`video-toggle ${isPlaying ? 'playing' : ''}`}
                  onClick={togglePlay}
                  disabled={!videoReady}
                  aria-label={isPlaying ? 'Pause video' : 'Play video'}
                >
                  {!videoReady ? (
                    <span className="video-loading">Loading video…</span>
                  ) : isPlaying ? (
                    <svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true">
                      <path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 24 24" width="38" height="38" aria-hidden="true">
                      <path d="M8 5v14l11-7z" fill="currentColor" />
                    </svg>
                  )}
                </button>
                {activeAnnotation && (
                  <div className="video-annotation" aria-live="polite">
                    <span className="video-annotation-kicker">
                      Annotation · {formatTime(activeAnnotation.start)}–
                      {formatTime(activeAnnotation.end ?? activeAnnotation.start + 8)}
                    </span>
                    <strong>{activeAnnotation.label}</strong>
                    <p>{activeAnnotation.body}</p>
                  </div>
                )}
              </div>
              {annotations.length > 0 && (
                <div className="annotation-column">
                  <AnnotationBrowser
                    annotations={annotations}
                    activeId={activeAnnotation?.id ?? null}
                    onSeek={seek}
                  />
                </div>
              )}
            </div>
          </section>
        )}

        <section className="workbench" aria-label="Analysis workbench">
          <div className="workbench-head">
            <span className="wb-title">Analysis workbench</span>
            <span className="wb-hint">
              Click or drag charts to seek and select regions for loop/zoom · switch figures
              with the tabs above · click an SSM cell for A↔B audition.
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

        <FigureTabs tabs={figureTabs} active={activeFigure} onSelect={setActiveFigure} />

        <Figure
          number={1}
          active={activeFigure === 1}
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
          active={activeFigure === 2}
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
          active={activeFigure === 3}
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
          active={activeFigure === 4}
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
          active={activeFigure === 5}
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
      <div className="page-scroll">
      <header className="masthead">
        <div className="masthead-rule">
          <nav className="site-nav" aria-label="Primary navigation">
            <button
              type="button"
              className={view === 'overview' ? 'active' : ''}
              onClick={showOverview}
            >
              Home
            </button>
            <button type="button" onClick={() => setMethodsOpen(true)}>
              About
            </button>
          </nav>
          <span>Prototype · 2026</span>
        </div>
        <div className="masthead-main">
          <div className="masthead-title-block">
            <h1
              style={
                {
                  '--masthead-underline': `url(${assetUrl('logos/brand-underline.svg')})`,
                } as CSSProperties
              }
            >
              German Music Cultures
            </h1>
            <p className="subtitle">
              An interactive repository of diverse heritages and creativities in a post-migration
              society.
            </p>
          </div>
        </div>
      </header>

      <div className={`layout ${view === 'overview' ? 'overview-layout' : ''}`}>
        {view === 'item' && index && (
          <TrackSidebar
            tracks={index.tracks}
            selectedId={selectedId}
            onSelect={(id) => void selectTrack(id)}
            onOverview={showOverview}
          />
        )}
        <main className={`main-column ${view === 'overview' ? 'overview-column' : ''}`}>
          {mainContent}
        </main>
      </div>

      <Colophon />
      </div>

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

      {track && (
        <PlayerDock
          track={track}
          isPlaying={isPlaying}
          currentTime={currentTime}
          onTogglePlay={togglePlay}
          onStepTrack={stepTrack}
          onSeek={seek}
          onSelectRange={handleSelectRange}
          selection={selection}
          viewRange={viewRange}
          markers={
            annotationMarkers.length || abMode
              ? [
                  ...(abMode
                    ? [
                        { time: abMode.a, label: 'A' },
                        { time: abMode.b, label: 'B' },
                      ]
                    : []),
                  ...annotationMarkers,
                ]
              : undefined
          }
        />
      )}
      <MethodsDrawer open={methodsOpen} onClose={() => setMethodsOpen(false)} />
    </div>
  );
}
