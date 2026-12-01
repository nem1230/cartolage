export type LngLat = [lng: number, lat: number];
export type DistanceUnit = 'mi' | 'km';
export type BBox = [minLng: number, minLat: number, maxLng: number, maxLat: number];

export type AreaQuery =
  | { kind: 'bbox'; bbox: BBox }
  | { kind: 'radius'; center: LngLat; radius: number; unit: DistanceUnit }
  | { kind: 'polygon'; polygon: GeoJSON.Polygon | GeoJSON.MultiPolygon }
  | { kind: 'adminUnits'; unitType: string; ids: string[] };

export class InvalidCoordinateError extends Error {
  readonly code = 'INVALID_COORDINATE';
  readonly component: 'lng' | 'lat';
  readonly value: number;

  constructor(component: 'lng' | 'lat', value: number) {
    super(`Invalid ${component}: ${String(value)}`);
    this.name = 'InvalidCoordinateError';
    this.component = component;
    this.value = value;
  }
}
