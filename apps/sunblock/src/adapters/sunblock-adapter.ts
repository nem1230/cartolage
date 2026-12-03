import { defaultWeights, scoreItems } from '@cartolage/skeleton';
import type { DataAdapter, ScoringModel } from '@cartolage/skeleton';
import { canopyGapOf } from '../recommendation/canopy-gap';
import { recommendFor } from '../recommendation/recommend';
import { toTractItem } from './tract-item';
import type { TractItem, TractProperties } from './tract-item';

export const SUNBLOCK_ATTRIBUTION =
  'City of Phoenix Office of Heat Response and Mitigation; NREL PVWatts';

/** Banner text when the build date is unknown (no manifest, or no usable date in it). */
export const SUNBLOCK_DATA_LABEL = 'Real data · City of Phoenix snapshot';

/** Banner text: real City of Phoenix data, as a snapshot, with the day the build script ran. */
export function sunblockDataLabel(builtOn: string | undefined): string {
  return builtOn === undefined ? SUNBLOCK_DATA_LABEL : `${SUNBLOCK_DATA_LABEL}, built ${builtOn}`;
}

/**
 * The build date (YYYY-MM-DD, UTC) of the prebuilt files, from the manifest the build script writes
 * next to them: the latest `retrievedAt` among its sources. `undefined` when there is none.
 */
export function buildDateFromManifest(manifest: unknown): string | undefined {
  const sources = (manifest as { sources?: unknown } | null)?.sources;
  if (typeof sources !== 'object' || sources === null) return undefined;
  let latest: number | undefined;
  for (const source of Object.values(sources)) {
    const stamp = (source as { retrievedAt?: unknown } | null)?.retrievedAt;
    if (typeof stamp !== 'string') continue;
    const ms = Date.parse(stamp);
    if (Number.isFinite(ms) && (latest === undefined || ms > latest)) latest = ms;
  }
  return latest === undefined ? undefined : new Date(latest).toISOString().slice(0, 10);
}

/** Reads the build date from `/data/manifest.json`. Never throws: the label just loses its date. */
async function fetchBuildDate(): Promise<string | undefined> {
  try {
    const res = await fetch('/data/manifest.json');
    if (!res.ok) return undefined;
    return buildDateFromManifest(await res.json());
  } catch {
    return undefined;
  }
}

/** Fixture-only adapter over the prebuilt Tracts_File. Declares no `fetch`. */
export function createSunblockAdapter(model: ScoringModel<TractItem>): DataAdapter<TractProperties> {
  /** Set by each successful `fixture()` call; read through `dataLabel`. */
  let builtOn: string | undefined;
  return {
    id: 'sunblock-tracts',
    label: 'Phoenix tract areas',
    attribution: SUNBLOCK_ATTRIBUTION,
    // Real data, so not 'demo'. It is a snapshot, not a live feed, which `dataLabel` says.
    dataMode: 'live',
    dataLabel: () => sunblockDataLabel(builtOn),
    async fixture() {
      const buildDate = fetchBuildDate();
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
      builtOn = await buildDate;
      return fc;
    },
  };
}
