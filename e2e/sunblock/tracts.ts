import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pointOnFeature from '@turf/point-on-feature';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import type { Candidate, LngLat } from '../support/map';

/** Id of the tracts GeoJSON source (the adapter id). */
export const TRACTS_SOURCE = 'sunblock-tracts';

/** The part of a tracts.geojson feature these tests read. */
interface TractFeature {
  type: 'Feature';
  id: number;
  properties: { tract_id: string };
  geometry: { type: 'Polygon' | 'MultiPolygon'; coordinates: unknown };
}

type TurfFeature = Parameters<typeof pointOnFeature>[0];

export interface Tract {
  /** GeoJSON feature id; the map's feature id. */
  id: string;
  /** Number in the label "Tract area N". */
  tractId: string;
  label: string;
}

const file = fileURLToPath(new URL('../../apps/sunblock/public/data/tracts.geojson', import.meta.url));
const features = (JSON.parse(readFileSync(file, 'utf8')) as { features: TractFeature[] }).features;

function bboxOf(f: TractFeature): [number, number, number, number] {
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  const walk = (c: unknown): void => {
    if (typeof (c as number[])[0] === 'number') {
      const [lng, lat] = c as number[];
      west = Math.min(west, lng!);
      east = Math.max(east, lng!);
      south = Math.min(south, lat!);
      north = Math.max(north, lat!);
    } else for (const k of c as unknown[]) walk(k);
  };
  walk(f.geometry.coordinates);
  return [west, south, east, north];
}

const BBOXES = new Map(features.map((f) => [String(f.id), bboxOf(f)]));

export const tracts: readonly Tract[] = features.map((f) => ({
  id: String(f.id),
  tractId: f.properties.tract_id,
  label: `Tract area ${f.properties.tract_id}`,
}));

export function tractByLabelNumber(tractId: string): Tract {
  const t = tracts.find((x) => x.tractId === tractId);
  if (t === undefined) throw new Error(`no tract with tract_id ${tractId}`);
  return t;
}

/** One click target per tract: a point guaranteed to lie inside the polygon. */
export function tractCandidates(ids?: ReadonlySet<string>): Candidate[] {
  return features
    .filter((f) => ids === undefined || ids.has(String(f.id)))
    .map((f) => ({
      id: String(f.id),
      lngLat: pointOnFeature(f as unknown as TurfFeature).geometry.coordinates as LngLat,
      bbox: BBOXES.get(String(f.id))!,
    }));
}

/**
 * Grid positions that lie inside no tract: places where a click hits only the basemap.
 * `around` is the map center; the grid spans about ±0.8° of longitude and ±0.4° of latitude.
 */
export function emptyCandidates(around: LngLat): Candidate[] {
  const out: Candidate[] = [];
  for (let i = -16; i <= 16; i++) {
    for (let j = -8; j <= 8; j++) {
      const lngLat: LngLat = [around[0] + i * 0.05, around[1] + j * 0.05];
      const [lng, lat] = lngLat;
      const inside = features.some((f) => {
        const b = BBOXES.get(String(f.id))!;
        if (lng < b[0] || lng > b[2] || lat < b[1] || lat > b[3]) return false;
        return booleanPointInPolygon(lngLat, f as unknown as Parameters<typeof booleanPointInPolygon>[1]);
      });
      if (!inside) out.push({ id: `${lng.toFixed(3)},${lat.toFixed(3)}`, lngLat });
    }
  }
  return out;
}
