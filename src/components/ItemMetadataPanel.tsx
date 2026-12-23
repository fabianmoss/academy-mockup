import type { TrackData } from '../types';

export function ItemMetadataPanel({ track }: { track: TrackData }) {
  const metadata = track.metadata;
  if (!metadata && !track.mcu) return null;
  const rows: [string, string | undefined][] = [
    ['MCU', track.mcu],
    ['Collection', metadata?.collection],
    ['Performers / contributors', metadata?.performers],
    ['Recording', metadata?.recording],
    ['Language / variety', metadata?.language],
    ['Rights holder', metadata?.rightsHolder],
    ['Licence', metadata?.license],
    ['Citation / reuse', metadata?.citationNote],
  ];
  return (
    <details className="item-metadata">
      <summary>About this item · provenance, rights &amp; metadata</summary>
      <dl className="item-metadata-grid">
        {rows
          .filter(([, value]) => Boolean(value))
          .map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>
      <p className="item-metadata-note">
        Placeholder fields marked “to be documented” will be completed during editorial review.
      </p>
    </details>
  );
}
