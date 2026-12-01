import { defaultWeights, scoreItems } from '@cartolage/skeleton';
import type { DataAdapter, ScoringModel } from '@cartolage/skeleton';
import { canopyGapOf } from '../recommendation/canopy-gap';
import { recommendFor } from '../recommendation/recommend';
import { toTractItem } from './tract-item';
import type { TractItem, TractProperties } from './tract-item';

export const SUNBLOCK_ATTRIBUTION =
  'City of Phoenix Office of Heat Response and Mitigation; NREL PVWatts';

/** Fixture-only adapter over the prebuilt Tracts_File. Declares no `fetch`. */
export function createSunblockAdapter(model: ScoringModel<TractItem>): DataAdapter<TractProperties> {
  return {
    id: 'sunblock-tracts',
    label: 'Phoenix tract areas',
    attribution: SUNBLOCK_ATTRIBUTION,
    dataMode: 'live',
    async fixture() {
      const res = await fetch('/data/tracts.geojson');
      if (!res.ok) {
        throw new Error(`Sunblock adapter: request for /data/tracts.geojson failed (HTTP ${res.status})`);
      }
      let fc: GeoJSON.FeatureCollection<GeoJSON.Geometry, TractProperties>;
      try {
        fc = (await res.json()) as GeoJSON.FeatureCollection<GeoJSON.Geometry, TractProperties>;
      } catch (err) {
        throw new Error(
          `Sunblock adapter: could not parse /data/tracts.geojson as JSON (${err instanceof Error ? err.message : String(err)})`,
        );
      }

      const items = fc.features.map(toTractItem);
      const ranked = scoreItems(items, model, defaultWeights(model), (t) => t.id);
      const scoreById = new Map(ranked.map((r) => [r.id, r.score]));
      const recs = recommendFor(
        items.map((t) => ({
          id: t.id,
          canopyGap: t.canopy_pct == null ? null : canopyGapOf(t.canopy_pct),
          solarOpportunity: t.solar_opportunity ?? null,
        })),
      );

      // feature.id is read, never assigned.
      for (const feature of fc.features) {
        const id = String(feature.id);
        const rec = recs.get(id);
        const score = scoreById.get(id);
        if (rec === undefined || score === undefined) {
          throw new Error(`Sunblock adapter: no score or recommendation for feature id ${id}`);
        }
        feature.properties.priority_score = score;
        feature.properties.recommendation_type = rec.type;
        feature.properties.recommendation_reason = rec.reason;
      }
      return fc;
    },
  };
}
