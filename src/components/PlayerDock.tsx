import {
  PlayerWaveform,
  formatTime,
  formatTimePrecise,
} from '../charts';
import type { TimeMarker, TimeView } from '../charts';
import type { TrackData } from '../types';

export function PlayerDock({
  track,
  isPlaying,
  currentTime,
  onTogglePlay,
  onStepTrack,
  onSeek,
  onSelectRange,
  selection,
  viewRange,
  markers,
}: {
  track: TrackData;
  isPlaying: boolean;
  currentTime: number;
  onTogglePlay: () => void;
  onStepTrack: (delta: number) => void;
  onSeek: (t: number) => void;
  onSelectRange: (start: number, end: number) => void;
  selection: TimeView | null;
  viewRange: TimeView | null;
  markers?: TimeMarker[];
}) {
  return (
    <div className="player-dock visible" aria-hidden={false}>
      <div className="player-inner">
        <div className="player-controls">
          <button
            type="button"
            className="icon-btn"
            onClick={() => onStepTrack(-1)}
            aria-label="Previous selected track"
          >
            <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
              <path d="M6 5h2v14H6zM19 5v14L9 12z" fill="currentColor" />
            </svg>
          </button>
          <button
            type="button"
            className="play-btn"
            onClick={onTogglePlay}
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
            onClick={() => onStepTrack(1)}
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
            onSeek={onSeek}
            onSelectRange={onSelectRange}
            selection={selection}
            view={viewRange}
            markers={markers}
          />
          <div className="player-times">
            <span>{formatTimePrecise(currentTime)}</span>
            <span>{formatTime(track.duration)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
