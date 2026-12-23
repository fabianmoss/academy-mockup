import { useEffect, useRef, useState } from 'react';
import { formatTime } from '../charts';
import type { VideoAnnotation } from '../types';

export function AnnotationBrowser({
  annotations,
  activeId,
  onSeek,
}: {
  annotations: VideoAnnotation[];
  activeId: string | null;
  onSeek: (t: number) => void;
}) {
  const [query, setQuery] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLButtonElement>(null);

  const trimmedQuery = query.trim().toLowerCase();
  const filtered = annotations
    .map((ann, index) => ({ ann, num: index + 1 }))
    .filter(({ ann, num }) => {
      if (!trimmedQuery) return true;
      const haystack = `${num} ${formatTime(ann.start)} ${formatTime(
        ann.end ?? ann.start + 8,
      )} ${ann.label} ${ann.body}`.toLowerCase();
      return haystack.includes(trimmedQuery);
    });

  useEffect(() => {
    const el = activeRef.current;
    const scroller = scrollRef.current;
    if (!el || !scroller) return;
    const elRect = el.getBoundingClientRect();
    const scrollerRect = scroller.getBoundingClientRect();
    if (elRect.top < scrollerRect.top || elRect.bottom > scrollerRect.bottom) {
      const target =
        scroller.scrollTop +
        (elRect.top - scrollerRect.top) -
        (scrollerRect.height - elRect.height) / 2;
      scroller.scrollTo({ top: Math.max(0, target), behavior: 'smooth' });
    }
  }, [activeId, trimmedQuery]);

  return (
    <aside className="annotation-panel" aria-label="Manual annotations">
      <div className="annotation-panel-head">
        <div>
          <span className="annotation-panel-kicker">Manual annotations</span>
          <strong>
            {filtered.length === annotations.length
              ? `${annotations.length} annotation${annotations.length === 1 ? '' : 's'}`
              : `${filtered.length} of ${annotations.length}`}
          </strong>
        </div>
        <span className="annotation-panel-hint">Click to seek</span>
      </div>
      <div className="annotation-controls">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter by time, label or text"
          aria-label="Filter annotations"
        />
        {trimmedQuery && (
          <button type="button" onClick={() => setQuery('')}>
            Clear
          </button>
        )}
      </div>
      <div className="annotation-scroll" ref={scrollRef}>
        {filtered.length === 0 ? (
          <p className="annotation-empty">No annotations match these filters.</p>
        ) : (
          <ol className="annotation-list">
            {filtered.map(({ ann, num }) => {
              const isActive = activeId === ann.id;
              return (
                <li key={ann.id}>
                  <button
                    ref={isActive ? activeRef : undefined}
                    type="button"
                    className={`annotation-item ${isActive ? 'active' : ''}`}
                    onClick={() => onSeek(ann.start)}
                  >
                    <span className="annotation-meta">
                      <span className="annotation-num">{num}</span>
                      <span className="annotation-time">{formatTime(ann.start)}</span>
                      <strong>{ann.label}</strong>
                    </span>
                    <span className="annotation-body">{ann.body}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </aside>
  );
}
