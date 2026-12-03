import { AdapterValidationError, distanceBetween, validateFeatureCollection } from '@cartolage/skeleton';
import type { AreaQuery, DataAdapter, ScoringModel } from '@cartolage/skeleton';
import { bayesianRating, categoryPriorMean, recencyValue } from '../scoring-model';
import { BAYESIAN_CONFIDENCE } from '../bayesian';
import { coverageFromHeaders, getLiveCoverage, liveDataLabel, setLiveCoverage } from '../live-coverage';
import { CATEGORY_CODE, PHOENIX_CENTER } from './place-item';
import type { PlaceItem, PlaceProperties } from './place-item';

export const DETOURS_ATTRIBUTION =
  'Tripadvisor; OpenStreetMap contributors; OpenFreeMap; OpenMapTiles';

const ADAPTER_ID = 'detours-places';
const KM_PER_MI = 1.609344;

type RadiusArea = Extract<AreaQuery, { kind: 'radius' }>;

const DEFAULT_AREA: RadiusArea = { kind: 'radius', center: PHOENIX_CENTER, radius: 60, unit: 'mi' };

/** Raised when the Places_Function answers with a non-OK HTTP status. */
export class PlacesRequestError extends Error {
  readonly status: number;
  constructor(status: number) {
    super(`Places request failed (HTTP ${status})`);
    this.name = 'PlacesRequestError';
    this.status = status;
  }
}

function toRadiusArea(area: AreaQuery): RadiusArea {
  if (area.kind !== 'radius') {
    throw new TypeError(`Detours adapter needs a radius AreaQuery, got "${area.kind}"`);
  }
  return area;
}

function radiusInMiles(area: RadiusArea): number {
  return area.unit === 'mi' ? area.radius : area.radius / KM_PER_MI;
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/** Throws AdapterValidationError naming the adapter when a required Detours property is missing. */
function checkRequired(feature: GeoJSON.Feature, index: number): void {
  const fail = (reason: string): never => {
    throw new AdapterValidationError(ADAPTER_ID, index, reason);
  };
  if (feature.id === undefined || feature.id === null) fail('feature id is missing');
  if (feature.geometry?.type !== 'Point') fail('geometry is not a Point');
  const p = (feature.properties ?? {}) as Record<string, unknown>;
  if (typeof p.location_id !== 'string' || p.location_id === '') fail('missing property "location_id"');
  if (typeof p.name !== 'string') fail('missing property "name"');
  if (p.category !== 'food' && p.category !== 'attractions') fail('missing or invalid property "category"');
  if (!isFiniteNumber(p.rating)) fail('missing property "rating"');
  if (!isFiniteNumber(p.num_reviews)) fail('missing property "num_reviews"');
  if (p.review_dates !== null && !Array.isArray(p.review_dates)) fail('missing property "review_dates"');
  if (typeof p.demo_data !== 'boolean') fail('missing property "demo_data"');
}

/**
 * Shared pure step for live and demo data: radius filter, demo `location_id`,
 * per-batch Bayesian rating, recency value, and the derived `category_code`.
 */
export function enrichAndFilter(
  fc: unknown,
  area: RadiusArea,
  now: Date = new Date(),
): GeoJSON.FeatureCollection<GeoJSON.Geometry, PlaceProperties> {
  const valid = validateFeatureCollection(ADAPTER_ID, fc);

  const kept = valid.features.filter((f) => {
    if (f.geometry.type !== 'Point') return true; // rejected by checkRequired below
    const [lng, lat] = f.geometry.coordinates;
    return distanceBetween(area.center, [lng as number, lat as number], area.unit) <= area.radius;
  });

  const prepared = kept.map((f, i) => {
    const props: Record<string, unknown> = { ...(f.properties ?? {}) };
    if (props.demo_data === true && props.osm_id !== undefined && props.osm_id !== null) {
      props.location_id = String(props.osm_id);
    }
    const next: GeoJSON.Feature = { ...f, properties: props };
    checkRequired(next, i);
    return next;
  });

  const batch = prepared.map((f) => f.properties as unknown as PlaceProperties);
  const priorMeans = {
    food: categoryPriorMean(batch, 'food'),
    attractions: categoryPriorMean(batch, 'attractions'),
  };

  const features = prepared.map((f) => {
    const p = f.properties as unknown as PlaceProperties;
    const properties: PlaceProperties = {
      ...p,
      bayesian_rating: bayesianRating(p.rating, p.num_reviews, priorMeans[p.category], BAYESIAN_CONFIDENCE),
      recency_value: recencyValue(p.review_dates, now),
      category_code: CATEGORY_CODE[p.category],
    };
    return { ...f, properties } as GeoJSON.Feature<GeoJSON.Geometry, PlaceProperties>;
  });

  return { type: 'FeatureCollection', features };
}

/** Structurally identical to PlaceProperties, but an object type alias so it satisfies `Record<string, unknown>`. */
type PlaceData = { [K in keyof PlaceProperties]: PlaceProperties[K] };

export function createDetoursAdapter(_model: ScoringModel<PlaceItem>): DataAdapter<PlaceData> {
  // FallbackSource.load carries no area, so the last requested area is kept here.
  let lastRequestedArea: RadiusArea | null = null;

  return {
    id: ADAPTER_ID,
    label: 'Phoenix places',
    attribution: DETOURS_ATTRIBUTION,
    timeoutMs: 8000,
    // Read after each live load: adds the capped-radius note to "Live data".
    dataLabel: () => liveDataLabel(getLiveCoverage()),
    async fetch(area, opts) {
      const radiusArea = toRadiusArea(area);
      lastRequestedArea = radiusArea; // recorded before any await
      const [lng, lat] = radiusArea.center;
      const radiusMi = radiusInMiles(radiusArea);
      const res = await fetch(`/api/places?lat=${lat}&lng=${lng}&radiusMi=${radiusMi}`, opts);
      if (!res.ok) throw new PlacesRequestError(res.status);
      const data = enrichAndFilter(await res.json(), radiusArea);
      if (opts?.signal?.aborted !== true) setLiveCoverage(coverageFromHeaders(res.headers, radiusArea.center));
      return data;
    },
    fallback: {
      id: 'places-demo',
      dataMode: 'demo',
      async load(opts) {
        setLiveCoverage(null); // demo data: no live coverage circle or note
        const res = await fetch('/data/places.geojson', opts);
        if (!res.ok) {
          throw new Error(`Detours adapter: request for /data/places.geojson failed (HTTP ${res.status})`);
        }
        return enrichAndFilter(await res.json(), lastRequestedArea ?? DEFAULT_AREA);
      },
    },
  };
}
