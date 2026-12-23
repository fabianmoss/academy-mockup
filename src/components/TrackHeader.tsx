import { formatTime, formatTimeRange } from '../charts';
import type { TrackData } from '../types';

export function TrackHeader({
  track,
  albumUrl,
}: {
  track: TrackData;
  albumUrl: string;
}) {
  const sourceUrl = track.sourceUrl ?? albumUrl;
  const sourceLink = `${sourceUrl}${sourceUrl.includes('?') ? '&' : '?'}t=${Math.floor(track.albumStart)}s`;
  return (
    <header className="track-header">
      <div className="track-kicker">
        <span>Plate {String(track.num).padStart(2, '0')}</span>
        <span className="track-region">{track.region}</span>
      </div>
      <h2>{track.title}</h2>
      <div className="track-subline">
        <span>
          {track.video ? 'Source segment' : 'Album segment'}{' '}
          {formatTimeRange(track.albumStart, track.albumEnd)} · clip{' '}
          {formatTime(track.duration)}
        </span>
        <a href={sourceLink} target="_blank" rel="noreferrer">
          Open source video ↗
        </a>
      </div>
      {track.note && (
        <p className="track-note">
          <span>Interpretive note</span>
          {track.note}
        </p>
      )}
    </header>
  );
}
