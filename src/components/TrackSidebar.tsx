import { formatTime } from '../charts';
import type { TrackSummary } from '../types';

export function TrackSidebar({
  tracks,
  selectedId,
  onSelect,
  onOverview,
}: {
  tracks: TrackSummary[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onOverview: () => void;
}) {
  return (
    <aside className="sidebar" aria-label="Repository item index">
      <button type="button" className="back-link" onClick={onOverview}>
        ← Repository
      </button>
      <div className="sidebar-head">
        <span className="sidebar-label">Repository items</span>
        <span className="sidebar-count">{tracks.length}</span>
      </div>
      <ol className="track-list">
        {tracks.map((tr) => (
          <li key={tr.id}>
            <button
              type="button"
              className={`track-button ${selectedId === tr.id ? 'active' : ''}`}
              onClick={() => onSelect(tr.id)}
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
    </aside>
  );
}
