/**
 * Splits the square around a search circle into a grid of bounding boxes, for APIs that cap the
 * area of one box search. Pure geometry on a sphere; no domain vocabulary.
 */

/** Mean Earth radius in km (the value Turf uses). */
const EARTH_RADIUS_KM = 6371.0088
const KM_PER_DEG_LAT = (Math.PI / 180) * EARTH_RADIUS_KM

export interface Box {
  swLat: number
  swLng: number
  neLat: number
  neLng: number
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

/**
 * `cols` × `rows` boxes covering the square of half-side `radiusKm` (times `margin`) around
 * `center`. Ordered row by row from the south-west. Every box has `swLat < neLat`. Near the poles or
 * the antimeridian the boxes are clamped to valid coordinates (out of scope, but never NaN).
 */
export function coveringTiles(
  center: { lat: number; lng: number },
  radiusKm: number,
  cols: number,
  rows: number,
  margin = 1.01,
): Box[] {
  const halfKm = radiusKm * margin
  const dLat = halfKm / KM_PER_DEG_LAT
  const cosLat = Math.max(Math.cos((center.lat * Math.PI) / 180), 1e-6)
  const dLng = Math.min(halfKm / (KM_PER_DEG_LAT * cosLat), 180)
  const south = clamp(center.lat - dLat, -90, 90)
  const north = clamp(center.lat + dLat, -90, 90)
  const west = clamp(center.lng - dLng, -180, 180)
  const east = clamp(center.lng + dLng, -180, 180)
  const boxes: Box[] = []
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      boxes.push({
        swLat: south + ((north - south) * r) / rows,
        neLat: south + ((north - south) * (r + 1)) / rows,
        swLng: west + ((east - west) * c) / cols,
        neLng: west + ((east - west) * (c + 1)) / cols,
      })
    }
  }
  return boxes
}

/** Area of a latitude/longitude box on the sphere, in km². */
export function boxAreaKm2(box: Box): number {
  const rad = Math.PI / 180
  const dLng = (box.neLng - box.swLng) * rad
  return EARTH_RADIUS_KM ** 2 * Math.abs(dLng) * Math.abs(Math.sin(box.neLat * rad) - Math.sin(box.swLat * rad))
}
