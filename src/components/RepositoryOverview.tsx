import { useState } from 'react';
import { formatTime } from '../charts';
import type { McuDefinition, TrackSummary } from '../types';

function trackMatchesMcu(track: TrackSummary, mcu: McuDefinition): boolean {
  return track.mcuId === mcu.id || (!track.mcuId && track.mcu === mcu.name);
}

export function RepositoryOverview({
  tracks,
  mcus,
  onSelect,
}: {
  tracks: TrackSummary[];
  mcus: McuDefinition[];
  onSelect: (id: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [mcuFilter, setMcuFilter] = useState('all');
  const [mediaFilter, setMediaFilter] = useState('all');
  const [collectionFilter, setCollectionFilter] = useState('all');

  const collections = Array.from(
    new Set(tracks.map((t) => t.metadata?.collection ?? 'Unassigned collection')),
  );
  const normalizedQuery = query.trim().toLowerCase();
  const filtered = tracks.filter((tr) => {
    if (mcuFilter !== 'all') {
      const selected = mcus.find((m) => m.id === mcuFilter);
      if (selected && !trackMatchesMcu(tr, selected)) return false;
    }
    if (mediaFilter !== 'all') {
      const kind = tr.video ? 'video' : 'audio';
      if (kind !== mediaFilter) return false;
    }
    if (
      collectionFilter !== 'all' &&
      (tr.metadata?.collection ?? 'Unassigned collection') !== collectionFilter
    ) {
      return false;
    }
    if (!normalizedQuery) return true;
    const metadataText = tr.metadata ? Object.values(tr.metadata).join(' ') : '';
    const haystack = `${tr.title} ${tr.region} ${tr.mcu ?? ''} ${tr.note ?? ''} ${metadataText}`.toLowerCase();
    return haystack.includes(normalizedQuery);
  });
  const hasFilter =
    Boolean(normalizedQuery) ||
    mcuFilter !== 'all' ||
    mediaFilter !== 'all' ||
    collectionFilter !== 'all';
  const groups = mcus.map((mcu) => ({
    mcu,
    items: filtered.filter((tr) => trackMatchesMcu(tr, mcu)),
  }));
  const knownIds = new Set(mcus.map((m) => m.id));
  const unmatched = filtered.filter(
    (tr) => !tr.mcuId || !knownIds.has(tr.mcuId),
  );
  if (unmatched.length) {
    groups.push({
      mcu: { id: '__other', number: 0, name: 'Unassigned items' },
      items: unmatched,
    });
  }
  const visibleGroups = hasFilter
    ? groups.filter((group) => group.items.length > 0 || mcuFilter === group.mcu.id)
    : groups;

  return (
    <section className="overview" aria-label="Repository overview">
      <div className="overview-head">
        <div>
          <h2>Musical Culture Units</h2>
          <p className="overview-lead">
            Grouped by Musical Culture Unit (MCU). Select an item to open its listening analysis,
            annotations and provenance.
          </p>
        </div>
      </div>

      <div className="overview-controls">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search titles, MCUs, regions, notes or metadata"
          aria-label="Search repository items"
        />
        <select
          value={mcuFilter}
          onChange={(e) => setMcuFilter(e.target.value)}
          aria-label="Filter by Musical Culture Unit"
        >
          <option value="all">All MCUs</option>
          {mcus.map((mcu) => (
            <option key={mcu.id} value={mcu.id}>
              MCU{mcu.number} · {mcu.name}
            </option>
          ))}
        </select>
        <select
          value={mediaFilter}
          onChange={(e) => setMediaFilter(e.target.value)}
          aria-label="Filter by media type"
        >
          <option value="all">All media</option>
          <option value="audio">Audio</option>
          <option value="video">Audiovisual</option>
        </select>
        <select
          value={collectionFilter}
          onChange={(e) => setCollectionFilter(e.target.value)}
          aria-label="Filter by collection"
        >
          <option value="all">All collections</option>
          {collections.map((collection) => (
            <option key={collection} value={collection}>
              {collection}
            </option>
          ))}
        </select>
        {hasFilter && (
          <button
            type="button"
            className="overview-clear"
            onClick={() => {
              setQuery('');
              setMcuFilter('all');
              setMediaFilter('all');
              setCollectionFilter('all');
            }}
          >
            Clear filters
          </button>
        )}
      </div>

      {visibleGroups.length === 0 ? (
        <p className="overview-empty">No repository items match the current search and filters.</p>
      ) : (
        <div className="mcu-groups">
          {visibleGroups.map(({ mcu, items }) => {
            const inactive = items.length === 0;
            const collectionsInGroup = Array.from(
              new Set(items.map((i) => i.metadata?.collection ?? 'Unassigned collection')),
            );
            return (
              <section
                key={mcu.id}
                className={`mcu-group ${inactive ? 'inactive' : ''}`}
                aria-label={`MCU${mcu.number} ${mcu.name}`}
              >
                <div className="mcu-head">
                  <div>
                    <span className="mcu-kicker">
                      Musical Culture Unit · MCU{mcu.number}
                    </span>
                    <h3>{mcu.name}</h3>
                  </div>
                  <span className="mcu-count">
                    {inactive
                      ? 'Inactive · no recording yet'
                      : `${items.length > 1 ? `${items.length} items · ` : ''}${collectionsInGroup.join(' · ')}`}
                  </span>
                </div>
                {inactive ? (
                  <div className="mcu-inactive">
                    <strong>No audio or video assigned yet.</strong>
                    <span>
                      This MCU is inactive in the prototype and ready for a recording to be
                      documented.
                    </span>
                  </div>
                ) : (
                  <div className="item-grid">
                    {items.map((tr) => (
                      <button
                        key={tr.id}
                        type="button"
                        className="item-card"
                        onClick={() => onSelect(tr.id)}
                      >
                        <span className="item-card-top">
                          <span className={`item-media ${tr.video ? 'video' : 'audio'}`}>
                            {tr.video ? 'Audiovisual' : 'Audio'}
                          </span>
                          <span>{formatTime(tr.duration)}</span>
                        </span>
                        <strong className="item-card-title">{tr.title}</strong>
                        <span className="item-card-meta">{tr.region}</span>
                        {tr.note && <span className="item-card-note">{tr.note}</span>}
                        <span className="item-card-action">Open analysis →</span>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

    </section>
  );
}
