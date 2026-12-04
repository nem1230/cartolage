import { AdapterValidationError, distanceBetween, validateFeatureCollection } from '@cartolage/skeleton';
import type { AreaQuery, DataAdapter, ScoringModel } from '@cartolage/skeleton';
import { bayesianRating, categoryPriorMean, recencyValue } from '../scoring-model';
import { BAYESIAN_CONFIDENCE } from '../bayesian';
import { CATEGORY_CODE, PHOENIX_CENTER } from './place-item';
import type { PlaceItem, PlaceProperties } from './place-item';

export const DETOURS_ATTRIBUTION =
  'Tripadvisor; OpenStreetMap contributors; OpenFreeMap; OpenMapTiles';

const ADAPTER_ID = 'detours-places';
const KM_PER_MI = 1.609344;

/**
 * Largest radius with live Tripadvisor data, in miles. The Places_Function covers at most this
 * circle (LIVE_MAX_RADIUS_MI in netlify/functions/places/tripadvisor-constants.ts, set by Terra's
 * 50 km² box limit and its 1-per-second search limit), so a larger radius goes straight to demo
 * data without calling it.
 */
export const LIVE_RADIUS_MAX_MI = 3;
/** How long the registry waits for the Places_Function before falling back to demo data. */
export const LIVE_TIMEOUT_MS = 11_000;
/** Tolerance for a km radius converted to miles (3 mi = 4.828032 km). */
const RADIUS_EPSILON_MI = 1e-6;

/** Banner text when demo data is shown because the radius is over LIVE_RADIUS_MAX_MI. */
export const RADIUS_TOO_LARGE_BANNER = `Tripadvisor data is only available with radius of ${LIVE_RADIUS_MAX_MI} miles or fewer. A value over ${LIVE_RADIUS_MAX_MI} miles utilizes demo data`;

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

/** Raised before any request when the radius is too large for live data. */
export class LiveRadiusTooLargeError extends Error {
  readonly radiusMi: number;
  constructor(radiusMi: number) {
    super(`Live data needs a radius of ${LIVE_RADIUS_MAX_MI} mi or less (got ${radiusMi} mi)`);
    this.name = 'LiveRadiusTooLargeError';
    this.radiusMi = radiusMi;
  }
}

/** True when `area` is small enough for live Tripadvisor data. */
export function allowsLiveData(area: RadiusArea): boolean {
  return radiusInMiles(area) <= LIVE_RADIUS_MAX_MI + RADIUS_EPSILON_MI;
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
    // The function answers within its 7 s deadline once running, but a cold start and the network
    // come on top. Wait just past Netlify's 10 s function limit so live data is not abandoned early.
    timeoutMs: LIVE_TIMEOUT_MS,
    async fetch(area, opts) {
      const radiusArea = toRadiusArea(area);
      lastRequestedArea = radiusArea; // recorded before any await
      const radiusMi = radiusInMiles(radiusArea);
      // Over the live limit: no request (it would fail and bill nothing useful); demo data instead.
      if (!allowsLiveData(radiusArea)) throw new LiveRadiusTooLargeError(radiusMi);
      const [lng, lat] = radiusArea.center;
      const res = await fetch(`/api/places?lat=${lat}&lng=${lng}&radiusMi=${radiusMi}`, opts);
      if (!res.ok) throw new PlacesRequestError(res.status);
      return enrichAndFilter(await res.json(), radiusArea);
    },
    fallback: {
      id: 'places-demo',
      dataMode: 'demo',
      // Over the live limit the banner explains it; otherwise live data failed and the app's
      // demoBannerText stays.
      dataLabel: () =>
        lastRequestedArea !== null && !allowsLiveData(lastRequestedArea) ? RADIUS_TOO_LARGE_BANNER : undefined,
      async load(opts) {
        const res = await fetch('/data/places.geojson', opts);
        if (!res.ok) {
          throw new Error(`Detours adapter: request for /data/places.geojson failed (HTTP ${res.status})`);
        }
        return enrichAndFilter(await res.json(), lastRequestedArea ?? DEFAULT_AREA);
      },
    },
  };
}
