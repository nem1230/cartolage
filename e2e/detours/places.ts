import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Candidate, LngLat } from '../support/map';

/** Id of the places GeoJSON source (the adapter id). */
export const PLACES_SOURCE = 'detours-places';

/** Id of the radius outline source the skeleton draws. */
export const OUTLINE_SOURCE = 'cl-area-outline';

export const PHOENIX_CENTER: LngLat = [-112.074, 33.4484];

interface PlaceFeature {
  id: number;
  geometry: { coordinates: LngLat };
  properties: { name: string; category: 'food' | 'attractions' };
}

export interface Place {
  /** GeoJSON feature id; the map's feature id. */
  id: string;
  name: string;
  /** Ranked-list and itinerary label: "Name · Food". */
  label: string;
  lngLat: LngLat;
}

const CATEGORY_LABEL = { food: 'Food', attractions: 'Attraction' } as const;

const file = fileURLToPath(new URL('../../apps/detours/public/data/places.geojson', import.meta.url));
const features = (JSON.parse(readFileSync(file, 'utf8')) as { features: PlaceFeature[] }).features;

/** Every demo place. Names that appear twice are left out, so a label identifies one place. */
export const places: readonly Place[] = (() => {
  const counts = new Map<string, number>();
  for (const f of features) counts.set(f.properties.name, (counts.get(f.properties.name) ?? 0) + 1);
  return features
    .filter((f) => counts.get(f.properties.name) === 1)
    .map((f) => ({
      id: String(f.id),
      name: f.properties.name,
      label: `${f.properties.name} · ${CATEGORY_LABEL[f.properties.category]}`,
      lngLat: f.geometry.coordinates,
    }));
})();

/** Click targets for every place. Duplicated names are included, so isolation counts every pin. */
export function placeCandidates(): Candidate[] {
  return features.map((f) => ({ id: String(f.id), lngLat: f.geometry.coordinates }));
}

/** Great-circle distance in miles. */
export function distanceMi(a: LngLat, b: LngLat): number {
  const R_MI = 3958.7613;
  const rad = (deg: number): number => (deg * Math.PI) / 180;
  const dLat = rad(b[1] - a[1]);
  const dLng = rad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * R_MI * Math.asin(Math.sqrt(h));
}
