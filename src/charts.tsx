import React, { useEffect, useRef, useState } from 'react';
import type {
  BeatData,
  FormantData,
  PitchData,
  QualityData,
  SsmData,
  TonalData,
} from './types';

export const COLORS = {
  paper: '#f3eee3',
  card: '#fbf9f3',
  ink: '#202a29',
  muted: '#706c62',
  faint: '#a7a091',
  rule: '#d8d1c1',
  teal: '#2f6f6a',
  tealLight: '#7ea7a1',
  ochre: '#b4742b',
  ochreLight: '#d9b27a',
  rust: '#9f4a36',
  indigo: '#3f4e78',
  indigoLight: '#8d9dbf',
  green: '#647b4f',
};

const SANS = '"IBM Plex Sans", "Helvetica Neue", Arial, sans-serif';
const MONO = '"IBM Plex Mono", "SFMono-Regular", Consolas, monospace';

export function setFont(ctx: CanvasRenderingContext2D, size: number, family = SANS, weight = '400') {
  ctx.font = `${weight} ${size}px ${family}`;
}

export function formatTime(sec: number): string {
  if (!Number.isFinite(sec)) return '0:00';
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return `${m}:${r.toString().padStart(2, '0')}`;
}

export function formatTimePrecise(sec: number): string {
  if (!Number.isFinite(sec)) return '0:00.0';
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${m}:${r.toFixed(1).padStart(4, '0')}`;
}

export function formatTimeRange(start: number, end: number): string {
  return `${formatTime(start)}–${formatTime(end)}`;
}

export interface Margin {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface TimeView {
  start: number;
  end: number;
}

export interface TimeMarker {
  time: number;
  label: string;
}

export interface ChartInteraction {
  view: TimeView;
  selection?: TimeView | null;
  onSelectRange?: (start: number, end: number) => void;
  markers?: TimeMarker[];
}

export const MARGIN: Margin = { left: 42, right: 14, top: 12, bottom: 24 };

export function plotBox(w: number, h: number, m: Margin) {
  return { x: m.left, y: m.top, w: Math.max(1, w - m.left - m.right), h: Math.max(1, h - m.top - m.bottom) };
}

type RGB = [number, number, number];

const CHROMA_STOPS: [number, RGB][] = [
  [0, [248, 244, 234]],
  [0.28, [231, 213, 177]],
  [0.55, [206, 157, 89]],
  [0.8, [83, 137, 129]],
  [1, [30, 59, 62]],
];

const SALIENCE_STOPS: [number, RGB][] = [
  [0, [248, 244, 234]],
  [0.22, [233, 235, 222]],
  [0.48, [164, 199, 190]],
  [0.72, [68, 130, 125]],
  [0.9, [37, 79, 84]],
  [1, [22, 40, 44]],
];

const SSM_STOPS: [number, RGB][] = [
  [0, [248, 244, 234]],
  [0.2, [231, 221, 194]],
  [0.45, [169, 190, 166]],
  [0.7, [72, 130, 124]],
  [0.88, [43, 85, 92]],
  [1, [25, 36, 42]],
];

function mapColor(stops: [number, RGB][], v: number): RGB {
  const x = Math.max(0, Math.min(1, v));
  for (let i = 0; i < stops.length - 1; i++) {
    const [a, ca] = stops[i];
    const [b, cb] = stops[i + 1];
    if (x <= b) {
      const f = (x - a) / Math.max(1e-6, b - a);
      return [
        Math.round(ca[0] + (cb[0] - ca[0]) * f),
        Math.round(ca[1] + (cb[1] - ca[1]) * f),
        Math.round(ca[2] + (cb[2] - ca[2]) * f),
      ];
    }
  }
  return stops[stops.length - 1][1];
}

function niceTimeStep(range: number): number {
  const target = range / 5;
  const candidates = [1, 2, 5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 300];
  for (const c of candidates) {
    if (c >= target) return c;
  }
  return 600;
}

export function drawTimeAxis(
  ctx: CanvasRenderingContext2D,
  box: { x: number; y: number; w: number; h: number },
  view: TimeView,
  opts: { grid?: boolean; ticks?: boolean } = {}
) {
  const { grid = true, ticks = true } = opts;
  const span = Math.max(1e-6, view.end - view.start);
  const step = niceTimeStep(span);
  const first = Math.ceil((view.start - 1e-9) / step) * step;
  const bottom = box.y + box.h;
  if (grid) {
    ctx.save();
    ctx.strokeStyle = 'rgba(112,108,98,0.14)';
    ctx.lineWidth = 1;
    for (let t = first; t <= view.end + 1e-6; t += step) {
      const x = box.x + ((t - view.start) / span) * box.w;
      ctx.beginPath();
      ctx.moveTo(x + 0.5, box.y);
      ctx.lineTo(x + 0.5, bottom);
      ctx.stroke();
    }
    ctx.restore();
  }
  if (ticks) {
    ctx.save();
    setFont(ctx, 9.5, MONO, '400');
    ctx.fillStyle = COLORS.muted;
    ctx.strokeStyle = COLORS.rule;
    ctx.lineWidth = 1;
    ctx.textBaseline = 'top';
    for (let t = first; t <= view.end + 1e-6; t += step) {
      const frac = (t - view.start) / span;
      const x = box.x + frac * box.w;
      ctx.beginPath();
      ctx.moveTo(x + 0.5, bottom);
      ctx.lineTo(x + 0.5, bottom + 4);
      ctx.stroke();
      let align: CanvasTextAlign = 'center';
      if (frac < 0.045) align = 'left';
      if (frac > 0.955) align = 'right';
      ctx.textAlign = align;
      ctx.fillText(formatTime(t), x, bottom + 7);
    }
    ctx.restore();
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function sampleUniform(values: number[], frac: number): number {
  if (!values.length) return 0;
  const x = clamp(frac, 0, 1) * (values.length - 1);
  const i = Math.floor(x);
  const j = Math.min(values.length - 1, i + 1);
  const f = x - i;
  return values[i] * (1 - f) + values[j] * f;
}

function sampleSeries(times: number[], values: number[], t: number): number | null {
  if (!times.length || !values.length) return null;
  if (t <= times[0]) return values[0];
  if (t >= times[times.length - 1]) return values[values.length - 1];
  let lo = 0;
  let hi = times.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t) lo = mid;
    else hi = mid;
  }
  const dt = times[hi] - times[lo] || 1e-6;
  const f = (t - times[lo]) / dt;
  return values[lo] * (1 - f) + values[hi] * f;
}

/* ------------------------------------------------------------------ */
/* PlotSurface: responsive canvas with zoom, selection, markers       */
/* ------------------------------------------------------------------ */

interface PlotSurfaceProps {
  height?: number;
  square?: boolean;
  duration: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number, m: Margin, view: TimeView) => void;
  deps: unknown[];
  currentTime: number;
  onSeek?: (t: number) => void;
  onSelectRange?: (start: number, end: number) => void;
  onGridClick?: (tx: number, ty: number) => void;
  gridHoverText?: (tx: number, ty: number) => string;
  margin?: Margin;
  ariaLabel: string;
  hoverText?: (t: number) => string;
  interactive?: boolean;
  showCursor?: boolean;
  crosshair?: boolean;
  view?: TimeView;
  selection?: TimeView | null;
  markers?: TimeMarker[];
  className?: string;
}

export function PlotSurface({
  height = 220,
  square = false,
  duration,
  draw,
  deps,
  currentTime,
  onSeek,
  onSelectRange,
  onGridClick,
  gridHoverText,
  margin = MARGIN,
  ariaLabel,
  hoverText,
  interactive = true,
  showCursor = true,
  crosshair = false,
  view,
  selection,
  markers,
  className = '',
}: PlotSurfaceProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(600);
  const [hoverT, setHoverT] = useState<number | null>(null);
  const [hoverY, setHoverY] = useState<number | null>(null);
  const [dragStart, setDragStart] = useState<number | null>(null);
  const [dragCurrent, setDragCurrent] = useState<number | null>(null);
  const [fontsReady, setFontsReady] = useState(false);
  const drawRef = useRef(draw);
  drawRef.current = draw;

  useEffect(() => {
    let mounted = true;
    if (document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (mounted) setFontsReady(true);
      });
    }
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      if (w > 0) setWidth(w);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const h = square
    ? Math.max(160, width - margin.left - margin.right + margin.top + margin.bottom)
    : height;

  const effectiveView = view && view.end > view.start ? view : { start: 0, end: duration };
  const viewStart = effectiveView.start;
  const viewEnd = effectiveView.end;
  const viewSpan = Math.max(1e-6, viewEnd - viewStart);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, h);
    drawRef.current(ctx, width, h, margin, effectiveView);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, h, fontsReady, viewStart, viewEnd, ...deps]);

  const boxW = Math.max(1, width - margin.left - margin.right);
  const boxH = Math.max(1, h - margin.top - margin.bottom);
  const timeToX = (t: number) => margin.left + ((t - viewStart) / viewSpan) * boxW;

  const eventPos = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    const relY = e.clientY - rect.top;
    const insideX = relX >= margin.left - 2 && relX <= margin.left + boxW + 2;
    const insideY = relY >= margin.top - 2 && relY <= margin.top + boxH + 2;
    const frac = clamp((relX - margin.left) / boxW, 0, 1);
    const fracY = clamp((relY - margin.top) / boxH, 0, 1);
    return {
      t: viewStart + frac * viewSpan,
      ty: viewStart + fracY * viewSpan,
      insideX,
      insideY,
      relY: clamp(relY, margin.top, margin.top + boxH),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive) return;
    const pos = eventPos(e);
    if (!pos.insideX) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    setDragStart(pos.t);
    setDragCurrent(pos.t);
    setHoverT(pos.t);
    if (crosshair) setHoverY(pos.relY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive) return;
    const pos = eventPos(e);
    if (dragStart != null) {
      setDragCurrent(pos.t);
      setHoverT(pos.t);
      if (crosshair) setHoverY(pos.relY);
      return;
    }
    setHoverT(pos.insideX ? pos.t : null);
    if (crosshair && pos.insideX) {
      setHoverY(pos.relY);
    } else {
      setHoverY(null);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive || dragStart == null) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      /* ignore */
    }
    const pos = eventPos(e);
    const endT = pos.t;
    const span = Math.abs(endT - dragStart);
    const dragThreshold = Math.max(0.2, viewSpan * 0.012);
    if (onSelectRange && span > dragThreshold) {
      onSelectRange(Math.min(dragStart, endT), Math.max(dragStart, endT));
      setHoverT(null);
    } else if (onGridClick) {
      onGridClick(pos.t, pos.ty);
    } else if (onSeek) {
      onSeek(pos.t);
    }
    setDragStart(null);
    setDragCurrent(null);
    setHoverY(crosshair ? pos.relY : null);
  };

  const handlePointerCancel = () => {
    setDragStart(null);
    setDragCurrent(null);
    setHoverT(null);
    setHoverY(null);
  };

  const handlePointerLeave = () => {
    if (dragStart == null) {
      setHoverT(null);
      setHoverY(null);
    }
  };

  const showHover =
    interactive && dragStart == null && hoverT != null && hoverT >= viewStart && hoverT <= viewEnd;
  const tipLeft = showHover ? Math.max(66, Math.min(width - 66, timeToX(hoverT))) : 0;
  const hoverTY =
    hoverY != null ? viewStart + ((hoverY - margin.top) / boxH) * viewSpan : (hoverT ?? viewStart);
  const hoverLabelText = showHover
    ? gridHoverText
      ? gridHoverText(hoverT, hoverTY)
      : hoverText
        ? hoverText(hoverT)
        : formatTime(hoverT)
    : '';
  const cursorVisible = showCursor && currentTime >= viewStart && currentTime <= viewEnd + 0.05;
  const cursorX = timeToX(currentTime);

  const dragActive = dragStart != null && dragCurrent != null;
  const dragRange: TimeView | null =
    dragActive && Math.abs(dragCurrent! - dragStart!) > Math.max(0.05, viewSpan * 0.006)
      ? { start: Math.min(dragStart!, dragCurrent!), end: Math.max(dragStart!, dragCurrent!) }
      : null;

  const renderBand = (range: TimeView, cls: string, key?: string) => {
    const s = Math.max(range.start, viewStart);
    const e = Math.min(range.end, viewEnd);
    if (e <= s) return null;
    const left = timeToX(s);
    const width = Math.max(1.5, timeToX(e) - left);
    return (
      <div
        key={key}
        className={cls}
        style={{ left, width, top: margin.top, height: boxH }}
      />
    );
  };

  const selectionNode = selection ? renderBand(selection, 'selection-band') : null;
  const dragNode = dragRange ? renderBand(dragRange, 'selection-band dragging') : null;
  const visibleMarkers = (markers ?? []).filter((m) => m.time >= viewStart && m.time <= viewEnd);

  return (
    <div
      ref={wrapRef}
      className={`plot-surface ${interactive ? 'interactive' : ''} ${className}`}
      style={{ height: h }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onPointerLeave={handlePointerLeave}
    >
      <canvas ref={canvasRef} role="img" aria-label={ariaLabel} />
      {selectionNode}
      {dragNode}
      {visibleMarkers.map((m) => (
        <div
          key={m.label}
          className={`chart-marker marker-${m.label.toLowerCase()}`}
          style={{ left: timeToX(m.time), top: margin.top, height: boxH }}
        >
          <span>{m.label}</span>
        </div>
      ))}
      {cursorVisible && (
        <>
          <div
            className="cursor-line"
            style={{ left: cursorX, top: margin.top, height: boxH }}
          />
          {square && (
            <div
              className="cursor-line horizontal"
              style={{
                left: margin.left,
                width: boxW,
                top: margin.top + ((currentTime - viewStart) / viewSpan) * boxH,
                height: 1,
              }}
            />
          )}
        </>
      )}
      {showHover && !square && (
        <div
          className="hover-line"
          style={{ left: timeToX(hoverT), top: margin.top, height: boxH }}
        />
      )}
      {showHover && square && (
        <>
          <div
            className="hover-line"
            style={{ left: timeToX(hoverT), top: margin.top, height: boxH }}
          />
          {crosshair && hoverY != null && (
            <div
              className="hover-line"
              style={{ left: margin.left, width: boxW, top: hoverY, height: 1 }}
            />
          )}
        </>
      )}
      {showHover && (
        <div className="hover-tip" style={{ left: tipLeft, top: margin.top }}>
          {hoverLabelText}
        </div>
      )}
      {dragRange && (
        <>
          <div
            className="hover-line"
            style={{ left: timeToX(dragRange.start), top: margin.top, height: boxH }}
          />
          <div
            className="hover-line"
            style={{ left: timeToX(dragRange.end), top: margin.top, height: boxH }}
          />
          <div
            className="hover-tip drag-tip"
            style={{
              left: clamp((timeToX(dragRange.start) + timeToX(dragRange.end)) / 2, 86, width - 86),
              top: margin.top,
            }}
          >
            {formatTimePrecise(dragRange.start)}–{formatTimePrecise(dragRange.end)}
          </div>
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* StaticCanvas                                                        */
/* ------------------------------------------------------------------ */

interface StaticCanvasProps {
  height?: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  deps: unknown[];
  ariaLabel: string;
  className?: string;
}

export function StaticCanvas({ height = 240, draw, deps, ariaLabel, className = '' }: StaticCanvasProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(320);
  const [fontsReady, setFontsReady] = useState(false);
  const drawRef = useRef(draw);
  drawRef.current = draw;

  useEffect(() => {
    let mounted = true;
    if (document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (mounted) setFontsReady(true);
      });
    }
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      if (w > 0) setWidth(w);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    drawRef.current(ctx, width, height);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, height, fontsReady, ...deps]);

  return (
    <div ref={wrapRef} className={`plot-surface static ${className}`} style={{ height }}>
      <canvas ref={canvasRef} role="img" aria-label={ariaLabel} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Shared chart components                                             */
/* ------------------------------------------------------------------ */

export function BeatChart({
  beat,
  waveform,
  duration,
  currentTime,
  onSeek,
  interaction,
}: {
  beat: BeatData;
  waveform: number[];
  duration: number;
  currentTime: number;
  onSeek: (t: number) => void;
  interaction: ChartInteraction;
}) {
  const draw = (ctx: CanvasRenderingContext2D, w: number, h: number, m: Margin, view: TimeView) => {
    const box = plotBox(w, h, m);
    const mid = box.y + box.h / 2;
    const amp = box.h * 0.46;
    ctx.fillStyle = 'rgba(47,111,106,0.045)';
    ctx.fillRect(box.x, box.y, box.w, box.h);

    // waveform silhouette sampled over the visible time window
    const nPts = Math.max(120, Math.round(box.w / 1.4));
    const top: [number, number][] = [];
    const bottom: [number, number][] = [];
    for (let i = 0; i < nPts; i++) {
      const frac = i / (nPts - 1);
      const t = view.start + frac * (view.end - view.start);
      const v = sampleUniform(waveform, t / duration);
      const x = box.x + frac * box.w;
      top.push([x, mid - v * amp]);
      bottom.push([x, mid + v * amp]);
    }
    ctx.beginPath();
    top.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    for (let i = bottom.length - 1; i >= 0; i--) ctx.lineTo(bottom[i][0], bottom[i][1]);
    ctx.closePath();
    ctx.fillStyle = 'rgba(47,111,106,0.30)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(31,65,63,0.48)';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    top.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.stroke();

    // onset envelope lower trace
    if (beat.envelope.length) {
      ctx.beginPath();
      for (let i = 0; i < nPts; i++) {
        const frac = i / (nPts - 1);
        const t = view.start + frac * (view.end - view.start);
        const v = sampleSeries(beat.envelopeTimes, beat.envelope, t) ?? 0;
        const x = box.x + frac * box.w;
        const y = box.y + box.h - 3 - v * box.h * 0.26;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = 'rgba(180,116,43,0.42)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    const visibleBeats = beat.beatTimes.filter((t) => t >= view.start && t <= view.end);
    const dense = visibleBeats.length > 80;
    ctx.save();
    const stable = beat.stable;
    ctx.lineWidth = 1;
    ctx.strokeStyle = stable
      ? `rgba(180,116,43,${dense ? 0.14 : 0.55})`
      : `rgba(180,116,43,${dense ? 0.09 : 0.27})`;
    if (!stable) ctx.setLineDash([2, 3]);
    visibleBeats.forEach((t) => {
      const x = box.x + ((t - view.start) / (view.end - view.start)) * box.w;
      ctx.beginPath();
      ctx.moveTo(x + 0.5, box.y);
      ctx.lineTo(x + 0.5, box.y + box.h);
      ctx.stroke();
    });
    ctx.setLineDash([]);
    ctx.strokeStyle = stable ? 'rgba(180,116,43,0.78)' : 'rgba(180,116,43,0.42)';
    if (!stable) ctx.setLineDash([2, 2]);
    visibleBeats.forEach((t) => {
      const x = box.x + ((t - view.start) / (view.end - view.start)) * box.w;
      ctx.beginPath();
      ctx.moveTo(x + 0.5, box.y);
      ctx.lineTo(x + 0.5, box.y + 9);
      ctx.moveTo(x + 0.5, box.y + box.h - 9);
      ctx.lineTo(x + 0.5, box.y + box.h);
      ctx.stroke();
    });
    ctx.restore();

    ctx.strokeStyle = 'rgba(112,108,98,0.3)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(box.x, mid + 0.5);
    ctx.lineTo(box.x + box.w, mid + 0.5);
    ctx.stroke();

    drawTimeAxis(ctx, box, view);

    ctx.save();
    setFont(ctx, 9.5, MONO);
    ctx.fillStyle = COLORS.muted;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillText(
      stable ? 'amber = tentative pulse grid' : 'dashed amber = weak / ambiguous pulse',
      box.x + box.w - 2,
      box.y + 3
    );
    ctx.restore();
  };

  return (
    <PlotSurface
      height={230}
      duration={duration}
      draw={draw}
      deps={[beat, waveform, duration]}
      currentTime={currentTime}
      onSeek={onSeek}
      view={interaction.view}
      selection={interaction.selection}
      onSelectRange={interaction.onSelectRange}
      markers={interaction.markers}
      ariaLabel="Waveform with beat markers and onset envelope"
      hoverText={(t) => `${formatTimePrecise(t)} · click to seek · drag to select`}
    />
  );
}

export function MultiPitchChart({
  pitch,
  duration,
  currentTime,
  onSeek,
  interaction,
}: {
  pitch: PitchData;
  duration: number;
  currentTime: number;
  onSeek: (t: number) => void;
  interaction: ChartInteraction;
}) {
  const mp = pitch;
  const margin: Margin = { left: 48, right: 14, top: 14, bottom: 34 };
  const logMin = Math.log2(mp.minHz);
  const logMax = Math.log2(mp.maxHz);
  const guides = [
    { midi: 43, label: 'G2' },
    { midi: 48, label: 'C3' },
    { midi: 55, label: 'G3' },
    { midi: 60, label: 'C4' },
    { midi: 67, label: 'G4' },
    { midi: 72, label: 'C5' },
    { midi: 79, label: 'G5' },
    { midi: 84, label: 'C6' },
  ];

  const draw = (ctx: CanvasRenderingContext2D, w: number, h: number, m: Margin, view: TimeView) => {
    const box = plotBox(w, h, m);
    const span = Math.max(1e-6, view.end - view.start);
    const xOf = (t: number) => box.x + ((t - view.start) / span) * box.w;
    const yFor = (hz: number) => {
      const l = Math.log2(Math.max(1, hz));
      return box.y + box.h - ((l - logMin) / (logMax - logMin)) * box.h;
    };

    // 1. harmonic pitch-salience background
    const sal = mp.salience;
    const salTimes = mp.salienceTimes;
    const nSal = sal.length;
    const rows = mp.nPitchBins;
    const rowH = box.h / rows;
    const edgeAt = (i: number) => {
      if (i <= 0) return 0;
      if (i >= nSal) return duration;
      return (salTimes[i - 1] + salTimes[i]) / 2;
    };
    if (nSal && salTimes.length === nSal) {
      for (let i = 0; i < nSal; i++) {
        const t0 = edgeAt(i);
        const t1 = edgeAt(i + 1);
        if (t1 <= view.start || t0 >= view.end) continue;
        const xa = Math.max(box.x, xOf(Math.max(t0, view.start)));
        const xb = Math.min(box.x + box.w, xOf(Math.min(t1, view.end)));
        if (xb <= xa) continue;
        const frame = sal[i];
        for (let r = 0; r < rows; r++) {
          const [cr, cg, cb] = mapColor(SALIENCE_STOPS, (frame[r] ?? 0) / 99);
          ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
          const y = box.y + box.h - (r + 1) * rowH;
          ctx.fillRect(xa, y, xb - xa + 0.4, rowH + 0.3);
        }
      }
    }

    // 2. log-frequency pitch grid
    ctx.save();
    setFont(ctx, 8.5, MONO);
    ctx.fillStyle = COLORS.muted;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (const g of guides) {
      const hz = 440 * Math.pow(2, (g.midi - 69) / 12);
      if (hz < mp.minHz || hz > mp.maxHz) continue;
      const y = yFor(hz);
      ctx.strokeStyle = 'rgba(32,42,41,0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(box.x, y + 0.5);
      ctx.lineTo(box.x + box.w, y + 0.5);
      ctx.stroke();
      ctx.fillText(g.label, box.x - 7, y);
    }
    ctx.restore();

    // 3. concurrent f0 trajectories overlaid on the salience field
    const times = mp.times;
    const frames = mp.frames;
    const linePath = new Path2D();
    const minGap = Math.max(0.04, span / Math.max(1, box.w * 1.4));
    const maxGap = Math.max(0.12, minGap * 2.2);
    const picks: { t: number; x: number; fs: number[] }[] = [];
    let lastT = -Infinity;
    for (let i = 0; i < times.length; i++) {
      const t = times[i];
      if (t < view.start - 0.3 || t > view.end + 0.3) continue;
      if (t - lastT < minGap) continue;
      const fs = frames[i];
      if (!fs || !fs.length) continue;
      lastT = t;
      picks.push({ t, x: xOf(t), fs });
    }
    // Link detections across adjacent displayed frames. Single-frame outliers
    // (no link to a neighbouring frame) are deliberately omitted so short
    // tracking glitches do not swamp the view.
    for (let i = 0; i < picks.length; i++) {
      const cur = picks[i];
      const prev = picks[i - 1];
      if (!prev || cur.t - prev.t >= maxGap) continue;
      for (const f of cur.fs) {
        let match = -1;
        let bestCents = 80;
        for (const pf of prev.fs) {
          const cents = Math.abs(1200 * Math.log2(f / pf));
          if (cents < bestCents) {
            bestCents = cents;
            match = pf;
          }
        }
        if (match > 0 && f >= mp.minHz && f <= mp.maxHz) {
          linePath.moveTo(prev.x, yFor(match));
          linePath.lineTo(cur.x, yFor(f));
        }
      }
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(box.x, box.y, box.w, box.h);
    ctx.clip();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(251,249,243,0.72)';
    ctx.lineWidth = 2.8;
    ctx.stroke(linePath);
    ctx.strokeStyle = 'rgba(159,74,54,0.88)';
    ctx.lineWidth = 1.25;
    ctx.stroke(linePath);
    ctx.restore();

    drawTimeAxis(ctx, box, view, { grid: false });
  };

  const hoverText = (t: number) => {
    const times = mp.times;
    if (!times.length) return `${formatTimePrecise(t)} · no multi-pitch estimate`;
    let lo = 0;
    let hi = times.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (times[mid] < t) lo = mid + 1;
      else hi = mid;
    }
    const idx =
      Math.abs(times[Math.max(0, lo - 1)] - t) < Math.abs(times[lo] - t)
        ? Math.max(0, lo - 1)
        : lo;
    if (Math.abs(times[idx] - t) > 0.3) return `${formatTimePrecise(t)} · no multi-pitch estimate`;
    const fs = mp.frames[idx] ?? [];
    if (!fs.length) return `${formatTimePrecise(times[idx])} · no f0 candidates`;
    const top = fs.slice(0, 3).map((f) => Math.round(f));
    const more = fs.length > 3 ? ` +${fs.length - 3}` : '';
    return `${formatTimePrecise(times[idx])} · f0 ${top.join(' / ')} Hz${more} · ${fs.length} candidate${fs.length > 1 ? 's' : ''}`;
  };

  return (
    <PlotSurface
      height={340}
      duration={duration}
      margin={margin}
      draw={draw}
      deps={[mp, duration]}
      currentTime={currentTime}
      onSeek={onSeek}
      view={interaction.view}
      selection={interaction.selection}
      onSelectRange={interaction.onSelectRange}
      markers={interaction.markers}
      ariaLabel="Multi-pitch salience field with overlaid concurrent fundamental-frequency estimates"
      hoverText={hoverText}
    />
  );
}

export const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];

export function PitchClassRose({ tonal }: { tonal: TonalData }) {
  const draw = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    const cx = w / 2;
    const cy = h / 2 + 2;
    const radius = Math.min(w, h) * 0.34;
    const vals = tonal.pitchClassProfile;
    const max = Math.max(...vals, 0.0001) || 1;
    ctx.save();
    [0.33, 0.66, 1].forEach((r) => {
      ctx.strokeStyle = 'rgba(112,108,98,0.2)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * r, 0, Math.PI * 2);
      ctx.stroke();
    });
    const n = 12;
    for (let i = 0; i < n; i++) {
      const angle = -Math.PI / 2 + (i * Math.PI * 2) / n;
      const v = vals[i] / max;
      const r0 = radius * 0.14;
      const r1 = r0 + (radius - r0) * Math.max(0.06, v);
      const isCenter = i === tonal.centerPc;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(r0, -6.5);
      ctx.lineTo(r1, -4);
      ctx.arc(r1, 0, 4, -Math.PI / 2, Math.PI / 2);
      ctx.lineTo(r0, 6.5);
      ctx.closePath();
      ctx.fillStyle = isCenter ? 'rgba(180,116,43,0.85)' : 'rgba(47,111,106,0.58)';
      ctx.fill();
      if (isCenter) {
        ctx.strokeStyle = COLORS.rust;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
      ctx.restore();
      const lx = cx + Math.cos(angle) * (radius + 19);
      const ly = cy + Math.sin(angle) * (radius + 19);
      ctx.save();
      setFont(ctx, isCenter ? 12 : 10.5, MONO, isCenter ? '500' : '400');
      ctx.fillStyle = isCenter ? COLORS.rust : COLORS.muted;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(NOTE_NAMES[i], lx, ly);
      ctx.restore();
    }
    ctx.restore();
  };
  return (
    <StaticCanvas
      height={280}
      draw={draw}
      deps={[tonal]}
      ariaLabel={`Circular pitch-class profile; highlighted center ${tonal.centerName}`}
    />
  );
}

export function ChromaHeatmap({
  tonal,
  duration,
  currentTime,
  onSeek,
  interaction,
}: {
  tonal: TonalData;
  duration: number;
  currentTime: number;
  onSeek: (t: number) => void;
  interaction: ChartInteraction;
}) {
  const draw = (ctx: CanvasRenderingContext2D, w: number, h: number, m: Margin, view: TimeView) => {
    const box = plotBox(w, h, m);
    const frames = tonal.chromaFrames;
    const rows = 12;
    if (!frames.length) return;
    const n = frames.length;
    const span = view.end - view.start;
    const xOf = (t: number) => box.x + ((t - view.start) / span) * box.w;
    const times = tonal.chromaTimes;
    const useTimes = times.length === n;
    const edgeAt = (i: number) => {
      if (!useTimes) return (i / n) * duration;
      if (i <= 0) return 0;
      if (i >= n) return duration;
      return (times[i - 1] + times[i]) / 2;
    };
    const cellH = box.h / rows;
    for (let i = 0; i < n; i++) {
      const t0 = edgeAt(i);
      const t1 = edgeAt(i + 1);
      if (t1 <= view.start || t0 >= view.end) continue;
      const xa = Math.max(box.x, xOf(Math.max(t0, view.start)));
      const xb = Math.min(box.x + box.w, xOf(Math.min(t1, view.end)));
      if (xb <= xa) continue;
      for (let pc = 0; pc < rows; pc++) {
        const v = frames[i][pc] ?? 0;
        const [r, g, b] = mapColor(CHROMA_STOPS, v);
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        const y = box.y + box.h - (pc + 1) * cellH;
        ctx.fillRect(xa, y, xb - xa + 0.4, cellH + 0.3);
      }
    }
    ctx.save();
    setFont(ctx, 8.5, MONO);
    ctx.fillStyle = COLORS.muted;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let pc = 0; pc < rows; pc++) {
      const y = box.y + box.h - (pc + 0.5) * cellH;
      ctx.fillText(NOTE_NAMES[pc], box.x - 7, y);
    }
    ctx.restore();
    drawTimeAxis(ctx, box, view, { grid: false });
  };
  const strongestAt = (t: number) => {
    const frames = tonal.chromaFrames;
    if (!frames.length) return '';
    const times = tonal.chromaTimes;
    let idx = 0;
    if (times.length === frames.length) {
      let bestD = Infinity;
      for (let i = 0; i < times.length; i++) {
        const d = Math.abs(times[i] - t);
        if (d < bestD) {
          bestD = d;
          idx = i;
        }
      }
    } else {
      idx = Math.max(0, Math.min(frames.length - 1, Math.floor((t / duration) * frames.length)));
    }
    const frame = frames[idx];
    let best = 0;
    frame.forEach((v, i) => {
      if (v > frame[best]) best = i;
    });
    const center = times.length === frames.length ? times[idx] : t;
    return `${formatTimePrecise(center)} · strongest ≈ ${NOTE_NAMES[best]}`;
  };
  return (
    <PlotSurface
      height={246}
      duration={duration}
      draw={draw}
      deps={[tonal, duration]}
      currentTime={currentTime}
      onSeek={onSeek}
      view={interaction.view}
      selection={interaction.selection}
      onSelectRange={interaction.onSelectRange}
      markers={interaction.markers}
      ariaLabel="Chroma heatmap showing fine-grained pitch-class energy over time"
      hoverText={strongestAt}
    />
  );
}

export function SsmChart({
  ssm,
  duration,
  currentTime,
  onSeek,
  interaction,
  onGridClick,
}: {
  ssm: SsmData;
  duration: number;
  currentTime: number;
  onSeek: (t: number) => void;
  interaction: ChartInteraction;
  onGridClick?: (tx: number, ty: number) => void;
}) {
  const margin: Margin = { left: 46, right: 14, top: 14, bottom: 30 };
  const draw = (ctx: CanvasRenderingContext2D, w: number, h: number, m: Margin, view: TimeView) => {
    const box = plotBox(w, h, m);
    const n = ssm.n;
    const span = view.end - view.start;
    // crop matrix indices to visible time range
    const i0 = clamp(Math.floor((view.start / duration) * n), 0, n - 1);
    const i1 = clamp(Math.ceil((view.end / duration) * n), i0 + 1, n);
    const dim = Math.max(1, i1 - i0);
    const off = document.createElement('canvas');
    off.width = dim;
    off.height = dim;
    const octx = off.getContext('2d');
    if (!octx) return;
    const img = octx.createImageData(dim, dim);
    for (let i = 0; i < dim; i++) {
      for (let j = 0; j < dim; j++) {
        const v = (ssm.matrix[i0 + i]?.[i0 + j] ?? 0) / 255;
        const [r, g, b] = mapColor(SSM_STOPS, v);
        const k = (i * dim + j) * 4;
        img.data[k] = r;
        img.data[k + 1] = g;
        img.data[k + 2] = b;
        img.data[k + 3] = 255;
      }
    }
    octx.putImageData(img, 0, 0);
    ctx.save();
    ctx.globalAlpha = Math.max(0.18, Math.min(1, dim / 14));
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(off, box.x, box.y, box.w, box.h);
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(box.x, box.y);
    ctx.lineTo(box.x + box.w, box.y + box.h);
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = 'rgba(112,108,98,0.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(box.x + 0.5, box.y + 0.5, box.w - 1, box.h - 1);

    const step = niceTimeStep(span);
    const first = Math.ceil((view.start - 1e-9) / step) * step;
    ctx.save();
    setFont(ctx, 9, MONO);
    ctx.fillStyle = COLORS.muted;
    ctx.strokeStyle = COLORS.rule;
    ctx.lineWidth = 1;
    for (let t = first; t <= view.end + 1e-6; t += step) {
      const frac = (t - view.start) / span;
      const x = box.x + frac * box.w;
      const y = box.y + frac * box.h;
      ctx.beginPath();
      ctx.moveTo(x + 0.5, box.y + box.h);
      ctx.lineTo(x + 0.5, box.y + box.h + 4);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(box.x, y + 0.5);
      ctx.lineTo(box.x - 4, y + 0.5);
      ctx.stroke();
      ctx.textAlign = frac < 0.045 ? 'left' : frac > 0.955 ? 'right' : 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(formatTime(t), x, box.y + box.h + 7);
      ctx.textAlign = 'right';
      ctx.textBaseline = frac < 0.045 ? 'top' : frac > 0.955 ? 'bottom' : 'middle';
      ctx.fillText(formatTime(t), box.x - 7, y);
    }
    setFont(ctx, 9.5, MONO);
    ctx.fillStyle = COLORS.muted;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText('time (s) →', box.x + box.w / 2, h - 1);
    ctx.save();
    ctx.translate(11, box.y + box.h / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('← time (s)', 0, 0);
    ctx.restore();
    ctx.restore();
  };

  const gridHoverText = (tx: number, ty: number) => {
    const n = ssm.n;
    const ix = clamp(Math.round((tx / duration) * (n - 1)), 0, n - 1);
    const iy = clamp(Math.round((ty / duration) * (n - 1)), 0, n - 1);
    const sim = (ssm.matrix[iy]?.[ix] ?? 0) / 255;
    return `A ${formatTimePrecise(tx)} ↔ B ${formatTimePrecise(ty)} · sim ${sim.toFixed(2)}`;
  };

  return (
    <div className="ssm-wrap">
      <PlotSurface
        square
        duration={duration}
        draw={draw}
        deps={[ssm, duration]}
        currentTime={currentTime}
        onSeek={onSeek}
        onSelectRange={interaction.onSelectRange}
        onGridClick={onGridClick}
        gridHoverText={gridHoverText}
        view={interaction.view}
        selection={interaction.selection}
        markers={interaction.markers}
        margin={margin}
        ariaLabel="Self-similarity matrix heatmap: darker cells indicate more similar moments"
        crosshair
      />
    </div>
  );
}

export function NoveltyChart({
  ssm,
  duration,
  currentTime,
  onSeek,
  interaction,
}: {
  ssm: SsmData;
  duration: number;
  currentTime: number;
  onSeek: (t: number) => void;
  interaction: ChartInteraction;
}) {
  const draw = (ctx: CanvasRenderingContext2D, w: number, h: number, m: Margin, view: TimeView) => {
    const box = plotBox(w, h, m);
    const vals = ssm.novelty;
    if (!vals.length) return;
    const nPts = Math.max(80, Math.round(box.w / 1.8));
    const pts: [number, number][] = [];
    for (let i = 0; i < nPts; i++) {
      const frac = i / (nPts - 1);
      const t = view.start + frac * (view.end - view.start);
      const v = sampleUniform(vals, t / duration);
      pts.push([box.x + frac * box.w, box.y + box.h - v * box.h * 0.9]);
    }
    ctx.beginPath();
    ctx.moveTo(box.x, box.y + box.h);
    pts.forEach(([x, y]) => ctx.lineTo(x, y));
    ctx.lineTo(box.x + box.w, box.y + box.h);
    ctx.closePath();
    ctx.fillStyle = 'rgba(180,116,43,0.16)';
    ctx.fill();
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.strokeStyle = 'rgba(159,74,54,0.85)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(112,108,98,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(box.x, box.y + box.h + 0.5);
    ctx.lineTo(box.x + box.w, box.y + box.h + 0.5);
    ctx.stroke();
    drawTimeAxis(ctx, box, view, { grid: false, ticks: true });
  };
  return (
    <PlotSurface
      height={94}
      duration={duration}
      draw={draw}
      deps={[ssm, duration]}
      currentTime={currentTime}
      onSeek={onSeek}
      onSelectRange={interaction.onSelectRange}
      view={interaction.view}
      selection={interaction.selection}
      markers={interaction.markers}
      margin={{ left: 46, right: 14, top: 8, bottom: 20 }}
      ariaLabel="Structural novelty curve derived from the self-similarity matrix"
      hoverText={(t) => `${formatTimePrecise(t)} · click to seek · drag to select`}
    />
  );
}

export function FormantScatter({
  formants,
  duration,
  currentTime,
  onSeek,
  interaction,
}: {
  formants: FormantData;
  duration: number;
  currentTime: number;
  onSeek: (t: number) => void;
  interaction: ChartInteraction;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(420);
  const [fontsReady, setFontsReady] = useState(false);
  const [hover, setHover] = useState<{ index: number; x: number; y: number } | null>(null);
  const height = 300;
  const margin: Margin = { left: 48, right: 14, top: 14, bottom: 34 };

  useEffect(() => {
    let mounted = true;
    if (document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (mounted) setFontsReady(true);
      });
    }
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      if (w > 0) setWidth(w);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pts = formants.points;
  const layout = (() => {
    const box = plotBox(width, height, margin);
    if (!pts.length) return { box, f1Min: 0, f1Max: 1, f2Min: 0, f2Max: 1 };
    const f1Min = Math.max(150, Math.min(...pts.map((p) => p[1])) * 0.9);
    const f1Max = Math.max(900, Math.max(...pts.map((p) => p[1])) * 1.05);
    const f2Min = Math.max(450, Math.min(...pts.map((p) => p[2])) * 0.9);
    const f2Max = Math.max(2600, Math.max(...pts.map((p) => p[2])) * 1.05);
    return { box, f1Min, f1Max, f2Min, f2Max };
  })();
  const { box, f1Min, f1Max, f2Min, f2Max } = layout;
  const xFor = (f2: number) => box.x + (1 - (f2 - f2Min) / (f2Max - f2Min || 1)) * box.w;
  const yFor = (f1: number) => box.y + ((f1 - f1Min) / (f1Max - f1Min || 1)) * box.h;

  const view = interaction.view;
  const selection = interaction.selection;
  const zoomed = view.start > 0.001 || view.end < duration - 0.001;
  const inView = (t: number) => !zoomed || (t >= view.start && t <= view.end);
  const classify = (t: number) => {
    const inSel = selection ? t >= selection.start && t <= selection.end : true;
    if (selection) {
      if (inSel && inView(t)) return { alpha: 0.9, radius: 1.95, active: true };
      return { alpha: 0.1, radius: 1.2, active: false };
    }
    if (zoomed) {
      if (inView(t)) return { alpha: 0.64, radius: 1.55, active: true };
      return { alpha: 0.1, radius: 1.2, active: false };
    }
    return { alpha: 0.42, radius: 1.45, active: true };
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const b = plotBox(width, height, margin);
    const allPts = formants.points;
    if (!allPts.length) {
      ctx.save();
      setFont(ctx, 12, SANS);
      ctx.fillStyle = COLORS.muted;
      ctx.textAlign = 'center';
      ctx.fillText('No reliable formant estimates for this track', width / 2, height / 2);
      ctx.restore();
      return;
    }
    const xOf = (f2: number) => b.x + (1 - (f2 - f2Min) / (f2Max - f2Min || 1)) * b.w;
    const yOf = (f1: number) => b.y + ((f1 - f1Min) / (f1Max - f1Min || 1)) * b.h;

    // grid + axes
    ctx.save();
    setFont(ctx, 9, MONO);
    ctx.fillStyle = COLORS.muted;
    ctx.strokeStyle = 'rgba(112,108,98,0.16)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = b.y + (i / 4) * b.h;
      ctx.beginPath();
      ctx.moveTo(b.x, y + 0.5);
      ctx.lineTo(b.x + b.w, y + 0.5);
      ctx.stroke();
      const val = f1Min + (1 - i / 4) * (f1Max - f1Min);
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${Math.round(val)}`, b.x - 7, y);
      const x = b.x + (i / 4) * b.w;
      ctx.beginPath();
      ctx.moveTo(x + 0.5, b.y);
      ctx.lineTo(x + 0.5, b.y + b.h);
      ctx.stroke();
      const f2val = f2Min + (1 - i / 4) * (f2Max - f2Min);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(`${Math.round(f2val)}`, x, b.y + b.h + 6);
    }
    setFont(ctx, 10, SANS);
    ctx.fillStyle = COLORS.muted;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText('F2 (Hz) — front ← → back', b.x + b.w / 2, b.y + b.h + 25);
    ctx.save();
    ctx.translate(13, b.y + b.h / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('F1 (Hz) — closed ↑ open ↓', 0, 0);
    ctx.restore();
    ctx.restore();

    // points coloured by time (global gradient), with view/selection emphasis
    const tMin = allPts[0][0];
    const tMax = allPts[allPts.length - 1][0] || 1;
    allPts.forEach(([t, f1, f2]) => {
      if (f1 < f1Min || f1 > f1Max || f2 < f2Min || f2 > f2Max) return;
      const cls = classify(t);
      if (cls.alpha < 0.05) return;
      const frac = (t - tMin) / Math.max(0.001, tMax - tMin);
      const color =
        frac < 0.5
          ? mapColor([[0, [47, 111, 106]], [1, [180, 116, 43]]], frac * 2)
          : mapColor([[0, [180, 116, 43]], [1, [159, 74, 54]]], (frac - 0.5) * 2);
      ctx.fillStyle = `rgba(${color[0]},${color[1]},${color[2]},${cls.alpha})`;
      ctx.beginPath();
      ctx.arc(xOf(f2), yOf(f1), cls.radius, 0, Math.PI * 2);
      ctx.fill();
    });

    // median crosshair
    if (formants.f1Median != null && formants.f2Median != null) {
      const mx = xOf(formants.f2Median);
      const my = yOf(formants.f1Median);
      ctx.save();
      ctx.strokeStyle = 'rgba(32,42,41,0.5)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(mx, b.y);
      ctx.lineTo(mx, b.y + b.h);
      ctx.moveTo(b.x, my);
      ctx.lineTo(b.x + b.w, my);
      ctx.stroke();
      ctx.restore();
    }

    // hover crosshair + highlighted point
    if (hover && allPts[hover.index]) {
      const p = allPts[hover.index];
      const hx = xOf(p[2]);
      const hy = yOf(p[1]);
      ctx.save();
      ctx.strokeStyle = 'rgba(32,42,41,0.32)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(hx, b.y);
      ctx.lineTo(hx, b.y + b.h);
      ctx.moveTo(b.x, hy);
      ctx.lineTo(b.x + b.w, hy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(251,249,243,0.95)';
      ctx.beginPath();
      ctx.arc(hx, hy, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(hx, hy, 5.2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = COLORS.ochre;
      ctx.beginPath();
      ctx.arc(hx, hy, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // time-color legend
    const grad = ctx.createLinearGradient(b.x + b.w - 100, 0, b.x + b.w, 0);
    grad.addColorStop(0, 'rgb(47,111,106)');
    grad.addColorStop(0.5, 'rgb(180,116,43)');
    grad.addColorStop(1, 'rgb(159,74,54)');
    ctx.fillStyle = grad;
    ctx.fillRect(b.x + b.w - 100, 2, 100, 3);
    ctx.save();
    setFont(ctx, 8.5, MONO);
    ctx.fillStyle = COLORS.muted;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('start', b.x + b.w - 100, 7);
    ctx.textAlign = 'right';
    ctx.fillText('end', b.x + b.w, 7);
    ctx.restore();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, height, fontsReady, formants, duration, view.start, view.end, selection?.start, selection?.end, hover, f1Min, f1Max, f2Min, f2Max]);

  const nearestPoint = (mx: number, my: number): { index: number; dist: number } | null => {
    if (!pts.length) return null;
    const b = box;
    let best = -1;
    let bestDist = 18;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const cls = classify(p[0]);
      if (!cls.active) continue;
      const px = b.x + (1 - (p[2] - f2Min) / (f2Max - f2Min || 1)) * b.w;
      const py = b.y + ((p[1] - f1Min) / (f1Max - f1Min || 1)) * b.h;
      const d = Math.hypot(px - mx, py - my);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    if (best < 0) return null;
    return { index: best, dist: bestDist };
  };

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const hit = nearestPoint(mx, my);
    if (!hit) {
      if (hover) setHover(null);
      return;
    }
    const p = pts[hit.index];
    setHover({ index: hit.index, x: xFor(p[2]), y: yFor(p[1]) });
  };

  const handleLeave = () => setHover(null);

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const hit = nearestPoint(mx, my);
    if (hit) onSeek(pts[hit.index][0]);
  };

  // playback marker: nearest formant frame to the current audio time
  let currentPoint: { x: number; y: number; time: number } | null = null;
  if (pts.length && inView(currentTime)) {
    let best = -1;
    let bestD = Math.max(0.55, duration * 0.025);
    for (let i = 0; i < pts.length; i++) {
      const d = Math.abs(pts[i][0] - currentTime);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    if (best >= 0) {
      const p = pts[best];
      currentPoint = { x: xFor(p[2]), y: yFor(p[1]), time: p[0] };
    }
  }

  const hovered = hover ? pts[hover.index] : null;

  return (
    <div
      ref={wrapRef}
      className="plot-surface formant-scatter interactive"
      style={{ height }}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      onClick={handleClick}
      role="application"
      aria-label="Interactive vowel-space scatter: hover a point to read time and formants, click to seek"
    >
      <canvas ref={canvasRef} style={{ display: 'block' }} />
      {currentPoint && (
        <div
          className="formant-current"
          style={{ left: currentPoint.x, top: currentPoint.y }}
          aria-hidden="true"
        />
      )}
      {hover && hovered && (
        <div
          className="hover-tip"
          style={{ left: clamp(hover.x, 74, width - 74), top: Math.max(hover.y, margin.top + 28) }}
        >
          {formatTimePrecise(hovered[0])} · F1 {Math.round(hovered[1])} · F2 {Math.round(hovered[2])} Hz · click to seek
        </div>
      )}
    </div>
  );
}

export function FormantTrack({
  formants,
  duration,
  currentTime,
  onSeek,
  interaction,
}: {
  formants: FormantData;
  duration: number;
  currentTime: number;
  onSeek: (t: number) => void;
  interaction: ChartInteraction;
}) {
  const draw = (ctx: CanvasRenderingContext2D, w: number, h: number, m: Margin, view: TimeView) => {
    const box = plotBox(w, h, m);
    const pts = formants.points;
    if (!pts.length) {
      drawTimeAxis(ctx, box, view);
      return;
    }
    const span = view.end - view.start;
    const gap = 16;
    const bandH = (box.h - gap) / 2;
    const bands = [
      {
        key: 'F1',
        idx: 1 as const,
        lo: 150,
        hi: 1300,
        color: COLORS.teal,
        ticks: [400, 700, 1000, 1300],
        y: box.y,
      },
      {
        key: 'F2',
        idx: 2 as const,
        lo: 400,
        hi: 3400,
        color: COLORS.ochre,
        ticks: [800, 1600, 2400, 3200],
        y: box.y + bandH + gap,
      },
    ];
    const visiblePts = pts.filter((p) => p[0] >= view.start - 0.2 && p[0] <= view.end + 0.2);
    const nBins = Math.max(120, Math.min(260, Math.round(span * 1.6)));
    for (const band of bands) {
      ctx.save();
      setFont(ctx, 9, MONO);
      ctx.strokeStyle = 'rgba(112,108,98,0.16)';
      ctx.lineWidth = 1;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      for (const tick of band.ticks) {
        const y = band.y + bandH - ((tick - band.lo) / (band.hi - band.lo)) * bandH;
        ctx.beginPath();
        ctx.moveTo(box.x, y + 0.5);
        ctx.lineTo(box.x + box.w, y + 0.5);
        ctx.stroke();
        ctx.fillStyle = COLORS.muted;
        ctx.fillText(String(tick), box.x - 7, y);
      }
      ctx.strokeStyle = 'rgba(112,108,98,0.34)';
      ctx.beginPath();
      ctx.moveTo(box.x, band.y + bandH + 0.5);
      ctx.lineTo(box.x + box.w, band.y + bandH + 0.5);
      ctx.stroke();
      setFont(ctx, 9, MONO, '500');
      ctx.fillStyle = band.color;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(`${band.key} (Hz)`, box.x + 4, band.y + 3);
      ctx.restore();

      const buckets: number[][] = Array.from({ length: nBins }, () => []);
      for (const p of visiblePts) {
        const t = clamp(p[0], view.start, view.end - 1e-6);
        const v = band.idx === 1 ? p[1] : p[2];
        if (v < band.lo || v > band.hi) continue;
        const b = Math.max(0, Math.min(nBins - 1, Math.floor(((t - view.start) / span) * nBins)));
        buckets[b].push(v);
      }
      const series: (number | null)[] = buckets.map((vals) => {
        if (!vals.length) return null;
        vals.sort((a, b) => a - b);
        return vals[Math.floor(vals.length / 2)];
      });
      const smoothed: (number | null)[] = series.map((v, i) => {
        const neigh = [series[i - 1], v, series[i + 1]].filter((x): x is number => x != null);
        if (v == null || neigh.length < 2) return v;
        neigh.sort((a, b) => a - b);
        return neigh[Math.floor(neigh.length / 2)];
      });

      ctx.save();
      ctx.strokeStyle = band.color;
      ctx.lineWidth = 1.55;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.rect(box.x, band.y, box.w, bandH);
      ctx.clip();
      let prevIdx: number | null = null;
      let prevX = 0;
      let prevY = 0;
      let pathOpen = false;
      for (let i = 0; i < smoothed.length; i++) {
        const v = smoothed[i];
        if (v == null) {
          if (pathOpen) {
            ctx.stroke();
            pathOpen = false;
          }
          prevIdx = null;
          continue;
        }
        const x = box.x + ((i + 0.5) / nBins) * box.w;
        const y = band.y + bandH - ((v - band.lo) / (band.hi - band.lo)) * bandH;
        if (prevIdx != null && i - prevIdx <= 2) {
          if (!pathOpen) {
            ctx.beginPath();
            ctx.moveTo(prevX, prevY);
            pathOpen = true;
          }
          ctx.lineTo(x, y);
        } else {
          if (pathOpen) {
            ctx.stroke();
            pathOpen = false;
          }
        }
        prevIdx = i;
        prevX = x;
        prevY = y;
      }
      if (pathOpen) ctx.stroke();
      ctx.restore();
    }
    drawTimeAxis(ctx, box, view, { grid: false });
  };

  const hover = (t: number) => {
    const pts = formants.points;
    if (!pts.length) return formatTimePrecise(t);
    let best = pts[0];
    let bd = Math.abs(pts[0][0] - t);
    for (const p of pts) {
      const d = Math.abs(p[0] - t);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    if (bd > 1.2) return `${formatTimePrecise(t)} · no stable formants`;
    return `${formatTimePrecise(best[0])} · F1 ${Math.round(best[1])} · F2 ${Math.round(best[2])} Hz`;
  };
  return (
    <PlotSurface
      height={300}
      duration={duration}
      draw={draw}
      deps={[formants, duration]}
      currentTime={currentTime}
      onSeek={onSeek}
      onSelectRange={interaction.onSelectRange}
      view={interaction.view}
      selection={interaction.selection}
      markers={interaction.markers}
      ariaLabel="Formant trajectories: F1 and F2 frequencies over time"
      hoverText={hover}
    />
  );
}

export function QualityChart({
  quality,
  duration,
  currentTime,
  onSeek,
  interaction,
}: {
  quality: QualityData;
  duration: number;
  currentTime: number;
  onSeek: (t: number) => void;
  interaction: ChartInteraction;
}) {
  const draw = (ctx: CanvasRenderingContext2D, w: number, h: number, m: Margin, view: TimeView) => {
    const box = plotBox(w, h, m);
    const span = view.end - view.start;
    const gap = 14;
    const topH = (box.h - gap) * 0.48;
    const botH = box.h - gap - topH;
    const top = { x: box.x, y: box.y, w: box.w, h: topH };
    const bot = { x: box.x, y: box.y + topH + gap, w: box.w, h: botH };

    const times = quality.times;
    const drawSeries = (
      target: { x: number; y: number; w: number; h: number },
      values: (number | null)[],
      range: [number, number],
      color: string,
      fill: string
    ) => {
      const [lo, hi] = range;
      ctx.save();
      ctx.beginPath();
      ctx.rect(target.x, target.y, target.w, target.h);
      ctx.clip();
      ctx.strokeStyle = 'rgba(112,108,98,0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(target.x, target.y + target.h + 0.5);
      ctx.lineTo(target.x + target.w, target.y + target.h + 0.5);
      ctx.stroke();
      if (lo < 0) {
        const zy = target.y + target.h - ((0 - lo) / (hi - lo)) * target.h;
        ctx.strokeStyle = 'rgba(112,108,98,0.3)';
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(target.x, zy + 0.5);
        ctx.lineTo(target.x + target.w, zy + 0.5);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      let prev: { x: number; y: number } | null = null;
      let lastT: number | null = null;
      values.forEach((v, i) => {
        const t = times[i];
        if (v == null || t < view.start - 0.1 || t > view.end + 0.1) {
          prev = null;
          lastT = null;
          return;
        }
        const x = target.x + ((t - view.start) / span) * target.w;
        const y = target.y + target.h - ((v - lo) / (hi - lo)) * target.h;
        if (prev && lastT != null && t - lastT < duration / 30) {
          ctx.fillStyle = fill;
          ctx.beginPath();
          ctx.moveTo(prev.x, target.y + target.h);
          ctx.lineTo(prev.x, prev.y);
          ctx.lineTo(x, y);
          ctx.lineTo(x, target.y + target.h);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(x, y);
          ctx.stroke();
        }
        prev = { x, y };
        lastT = t;
      });
      ctx.restore();
    };

    const hnrVals = quality.hnr.filter((v): v is number => v != null);
    const hnrLo = Math.min(-5, hnrVals.length ? Math.min(...hnrVals) : -5);
    const hnrHi = Math.max(20, hnrVals.length ? Math.max(...hnrVals) : 20);
    drawSeries(top, quality.hnr, [hnrLo, Math.min(hnrHi, 40)], 'rgba(47,111,106,0.9)', 'rgba(47,111,106,0.13)');
    const cVals = quality.centroid.filter((v): v is number => v != null);
    const cHi = Math.max(2000, cVals.length ? Math.max(...cVals) : 2000);
    drawSeries(bot, quality.centroid, [0, cHi], 'rgba(180,116,43,0.9)', 'rgba(180,116,43,0.13)');

    ctx.save();
    setFont(ctx, 9.5, MONO);
    ctx.fillStyle = COLORS.teal;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(`HNR (dB)  ${Math.round(hnrLo)}–${Math.round(Math.min(hnrHi, 40))}`, top.x + 4, top.y + 2);
    ctx.fillStyle = COLORS.ochre;
    ctx.fillText(`spectral centroid (Hz)  0–${Math.round(cHi)}`, bot.x + 4, bot.y + 2);
    ctx.restore();

    drawTimeAxis(ctx, box, view, { grid: false });
  };

  const hover = (t: number) => {
    const times = quality.times;
    if (!times.length) return formatTimePrecise(t);
    const idx = Math.max(0, Math.min(times.length - 1, Math.round((t / duration) * (times.length - 1))));
    const hnr = quality.hnr[idx];
    const cen = quality.centroid[idx];
    return `${formatTimePrecise(t)} · HNR ${hnr == null ? '—' : Math.round(hnr)} dB · centroid ${cen == null ? '—' : Math.round(cen)} Hz`;
  };
  return (
    <PlotSurface
      height={258}
      duration={duration}
      draw={draw}
      deps={[quality, duration]}
      currentTime={currentTime}
      onSeek={onSeek}
      onSelectRange={interaction.onSelectRange}
      view={interaction.view}
      selection={interaction.selection}
      markers={interaction.markers}
      ariaLabel="Voice quality timelines: harmonics-to-noise ratio and spectral centroid"
      hoverText={hover}
    />
  );
}

/* ------------------------------------------------------------------ */
/* Player waveform with drag selection + A/B & zoom overlays           */
/* ------------------------------------------------------------------ */

export function PlayerWaveform({
  waveform,
  beats,
  duration,
  currentTime,
  onSeek,
  onSelectRange,
  selection,
  view,
  markers,
}: {
  waveform: number[];
  beats: BeatData | null;
  duration: number;
  currentTime: number;
  onSeek: (t: number) => void;
  onSelectRange?: (start: number, end: number) => void;
  selection?: TimeView | null;
  view?: TimeView | null;
  markers?: TimeMarker[];
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(600);
  const [hoverT, setHoverT] = useState<number | null>(null);
  const [dragStart, setDragStart] = useState<number | null>(null);
  const [dragCurrent, setDragCurrent] = useState<number | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      if (w > 0) setWidth(w);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const h = 52;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, h);
    const mid = h / 2;
    const n = waveform.length;
    const bw = width / n;
    const progress = duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;
    for (let i = 0; i < n; i++) {
      const played = i / n <= progress;
      const bh = Math.max(1.5, waveform[i] * (h - 8));
      ctx.fillStyle = played ? 'rgba(47,111,106,0.88)' : 'rgba(112,108,98,0.34)';
      const x = i * bw;
      const r = Math.min(1.3, bw * 0.35);
      ctx.beginPath();
      ctx.roundRect(x + 0.4, mid - bh / 2, Math.max(1, bw - 0.8), bh, r);
      ctx.fill();
    }
    if (beats) {
      ctx.save();
      ctx.fillStyle = 'rgba(180,116,43,0.75)';
      beats.beatTimes.forEach((t) => {
        if (t > duration) return;
        const x = (t / duration) * width;
        ctx.fillRect(x - 0.5, 0, 1, 5);
      });
      ctx.restore();
    }
    if (progress > 0) {
      const x = progress * width;
      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x, 2);
      ctx.lineTo(x, h - 2);
      ctx.stroke();
      ctx.fillStyle = COLORS.ink;
      ctx.beginPath();
      ctx.arc(x, 2, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [waveform, beats, duration, currentTime, width]);

  const timeAt = (e: React.PointerEvent<HTMLDivElement>): number => {
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
    return frac * duration;
  };

  const handleDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const t = timeAt(e);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    setDragStart(t);
    setDragCurrent(t);
    setHoverT(t);
  };
  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const t = timeAt(e);
    setHoverT(t);
    if (dragStart != null) setDragCurrent(t);
  };
  const handleUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStart == null) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      /* ignore */
    }
    const endT = timeAt(e);
    const span = Math.abs(endT - dragStart);
    if (onSelectRange && span > Math.max(0.25, duration * 0.008)) {
      onSelectRange(Math.min(dragStart, endT), Math.max(dragStart, endT));
    } else {
      onSeek(endT);
    }
    setDragStart(null);
    setDragCurrent(null);
  };
  const handleLeave = () => {
    if (dragStart == null) setHoverT(null);
  };

  const dragRange =
    dragStart != null && dragCurrent != null && Math.abs(dragCurrent - dragStart) > Math.max(0.1, duration * 0.004)
      ? { start: Math.min(dragStart, dragCurrent), end: Math.max(dragStart, dragCurrent) }
      : null;

  const bandStyle = (r: TimeView) => {
    const left = (Math.max(0, r.start) / duration) * 100;
    const width = ((Math.min(duration, r.end) - Math.max(0, r.start)) / duration) * 100;
    return { left: `${left}%`, width: `${width}%` };
  };

  return (
    <div
      ref={wrapRef}
      className="player-wave"
      role="slider"
      aria-label="Seek within track; drag to select a region"
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(currentTime)}
      tabIndex={0}
      onPointerDown={handleDown}
      onPointerMove={handleMove}
      onPointerUp={handleUp}
      onPointerCancel={() => {
        setDragStart(null);
        setDragCurrent(null);
      }}
      onPointerLeave={handleLeave}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') onSeek(Math.min(duration, currentTime + 5));
        if (e.key === 'ArrowLeft') onSeek(Math.max(0, currentTime - 5));
      }}
    >
      <canvas ref={canvasRef} aria-hidden="true" />
      {view && view.end - view.start < duration - 0.05 && (
        <div className="player-viewport" style={bandStyle(view)} />
      )}
      {selection && <div className="player-selection" style={bandStyle(selection)} />}
      {dragRange && <div className="player-selection dragging" style={bandStyle(dragRange)} />}
      {markers?.map((m) => (
        <div
          key={m.label}
          className={`player-marker marker-${m.label.toLowerCase()}`}
          style={{ left: `${(m.time / duration) * 100}%` }}
        >
          <span>{m.label}</span>
        </div>
      ))}
      {hoverT != null && (
        <div
          className="hover-tip player-tip"
          style={{ left: `${clamp((hoverT / duration) * 100, 4, 96)}%` }}
        >
          {dragRange
            ? `${formatTimePrecise(dragRange.start)}–${formatTimePrecise(dragRange.end)}`
            : formatTimePrecise(hoverT)}
        </div>
      )}
    </div>
  );
}
