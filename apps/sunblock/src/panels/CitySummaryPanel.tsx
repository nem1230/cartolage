import type { ReactElement } from 'react';
import type { PanelProps } from '@cartolage/skeleton';
import type { TractItem } from '../adapters/tract-item';
import { buildSummaryTiles, summarizeCity } from './city-summary';
import type { CitySummaryOptions } from './city-summary';

export interface CitySummaryViewProps extends CitySummaryOptions {
  tracts: readonly TractItem[];
}

/** Presentational summary. `targetPct` is optional and absent unless a caller supplies it. */
export function CitySummaryView({ tracts, targetPct }: CitySummaryViewProps): ReactElement {
  const options: CitySummaryOptions = targetPct === undefined ? {} : { targetPct };
  const tiles = buildSummaryTiles(summarizeCity(tracts, options), options);

  return (
    <div className="sb-city-summary">
      <ul className="sb-city-summary-tiles">
        {tiles.map((tile) => (
          <li key={tile.id} className={`sb-city-summary-tile sb-city-summary-tile-${tile.id}`}>
            <span className="sb-city-summary-label">{tile.label}</span>
            <span className="sb-city-summary-value">{tile.value}</span>
            {tile.note === undefined ? null : <span className="sb-city-summary-note">{tile.note}</span>}
          </li>
        ))}
      </ul>
      {tracts.length === 0 ? (
        <p className="sb-city-summary-empty">No tracts are scored yet.</p>
      ) : null}
    </div>
  );
}

/** Citywide figures for the scored tracts. Descriptive only. */
export function CitySummaryPanel({ items }: PanelProps<TractItem>): ReactElement {
  return <CitySummaryView tracts={items.map((s) => s.item)} />;
}
