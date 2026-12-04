// Pure Terra request and response shapes. No network calls, no src/ imports.
import { coveringTiles, type Box } from './search-tiles'
import {
  APPROXIMATE_CENTROID_LNGLAT,
  PLACES_PER_BOX,
  REVIEW_DATE_FIELDS,
  SEARCH_GRID_COLS,
  SEARCH_GRID_ROWS,
  LIVE_MAX_RADIUS_MI,
  SHARED_COORDINATE_MIN_PLACES,
} from './tripadvisor-constants'

export const TERRA_BASE_URL = 'https://terra.tripadvisor.com/api'

export type Category = 'food' | 'attractions'

// [lng, lat] (GeoJSON order); declared locally so the function imports nothing from the skeleton.
type LngLat = [number, number]

export interface NearbyPlace {
  locationId: string
  name: string
  category: Category
  rating: number
  numReviews: number
  lngLat: LngLat
  webUrl?: string
  ratingImageUrl?: string
}

export type UpstreamOutcome =
  | { kind: 'ok'; body: unknown }
  /** `fieldErrors` is Terra's validation message, read only from a 400 body. */
  | { kind: 'http-error'; status: number; fieldErrors?: string }

/** Radius the Nearby box grid covers, in miles: the requested one, capped at LIVE_MAX_RADIUS_MI. */
export function liveRadiusMi(radiusMi: number): number {
  return Math.min(radiusMi, LIVE_MAX_RADIUS_MI)
}

export function buildUpstreamHeaders(env: {
  TRIPADVISOR_API_KEY?: string
  TRIPADVISOR_REFERER?: string
}): Record<string, string> {
  const headers: Record<string, string> = {
    'X-API-Key': env.TRIPADVISOR_API_KEY ?? '',
    Accept: 'application/json',
  }
  if (env.TRIPADVISOR_REFERER) headers.Referer = env.TRIPADVISOR_REFERER
  return headers
}

const KM_PER_MI = 1.609344

/**
 * Boxes searched for one request: the square around the circle (radius capped by liveRadiusMi)
 * split into SEARCH_GRID_COLS × SEARCH_GRID_ROWS, row by row from the south-west.
 */
export function nearbyBoxes(params: { lat: number; lng: number; radiusMi: number }): Box[] {
  return coveringTiles(params, liveRadiusMi(params.radiusMi) * KM_PER_MI, SEARCH_GRID_COLS, SEARCH_GRID_ROWS)
}

/** Bounding-box Nearby search (sorted by rating), PLACES_PER_BOX places. Coordinates to 6 decimals. */
export function buildNearbyBoxUrl(box: Box, category: string): string {
  const f = (n: number): string => n.toFixed(6)
  return (
    `${TERRA_BASE_URL}/locations/nearby?sw_lat=${f(box.swLat)}&sw_lon=${f(box.swLng)}` +
    `&ne_lat=${f(box.neLat)}&ne_lon=${f(box.neLng)}&category=${category}&sort=rating,desc&size=${PLACES_PER_BOX}`
  )
}

export function buildReviewsUrl(id: string): string {
  return `${TERRA_BASE_URL}/locations/${encodeURIComponent(id)}/reviews?size=5`
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function finiteNumber(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined
}

function nonEmptyString(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined
}

/** Terra sends `{ language, value, primary }`; `name` is kept as a fallback. */
function nameText(entry: Record<string, unknown>): string | undefined {
  return nonEmptyString(entry.value) ?? nonEmptyString(entry.name)
}

function pickName(names: unknown): string | undefined {
  if (!Array.isArray(names)) return undefined
  const entries = names.filter(isRecord)
  const primary = entries.find((n) => n.primary === true && nameText(n) !== undefined)
  const chosen = primary ?? entries.find((n) => nameText(n) !== undefined)
  return chosen ? nameText(chosen) : undefined
}

/** Number of items in a Terra body's `data` array (Nearby or reviews; 0 when malformed). */
export function dataItemCount(body: unknown): number {
  return isRecord(body) && Array.isArray(body.data) ? body.data.length : 0
}

const roundTo4 = (n: number): number => Math.round(n * 1e4) / 1e4

/**
 * Splits one Nearby response's places into kept and approximate. Approximate means at
 * APPROXIMATE_CENTROID_LNGLAT (to 4 decimals), or at a coordinate pair that
 * SHARED_COORDINATE_MIN_PLACES or more places in the same response share exactly.
 */
export function excludeApproximate(places: readonly NearbyPlace[]): {
  kept: NearbyPlace[]
  excluded: number
} {
  const [cLng, cLat] = APPROXIMATE_CENTROID_LNGLAT
  const key = (p: NearbyPlace): string => `${p.lngLat[0]},${p.lngLat[1]}`
  const counts = new Map<string, number>()
  for (const p of places) counts.set(key(p), (counts.get(key(p)) ?? 0) + 1)
  const kept = places.filter((p) => {
    const atCentroid = roundTo4(p.lngLat[0]) === roundTo4(cLng) && roundTo4(p.lngLat[1]) === roundTo4(cLat)
    return !atCentroid && (counts.get(key(p)) ?? 0) < SHARED_COORDINATE_MIN_PLACES
  })
  return { kept, excluded: places.length - kept.length }
}

export function parseNearbyResponse(body: unknown, category: Category): NearbyPlace[] {
  if (!isRecord(body) || !Array.isArray(body.data)) return []
  const out: NearbyPlace[] = []
  for (const item of body.data) {
    if (!isRecord(item)) continue
    const loc = isRecord(item.location) ? item.location : item

    const rawId = loc.id
    const locationId =
      typeof rawId === 'string' && rawId.length > 0
        ? rawId
        : typeof rawId === 'number' && Number.isFinite(rawId)
          ? String(rawId)
          : undefined
    if (locationId === undefined) continue

    const name = pickName(loc.names)
    if (name === undefined) continue

    const coords = isRecord(loc.coordinates) ? loc.coordinates : undefined
    const lat = finiteNumber(coords?.latitude)
    const lng = finiteNumber(coords?.longitude)
    if (lat === undefined || lng === undefined) continue
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) continue

    const tr = isRecord(loc.traveler_ratings) ? loc.traveler_ratings : undefined
    const overall = isRecord(tr?.overall) ? tr.overall : undefined
    const rating = finiteNumber(overall?.rating)
    if (rating === undefined) continue
    const count = finiteNumber(overall?.count)

    const urls = isRecord(loc.urls) ? loc.urls : undefined
    const ta = isRecord(urls?.tripadvisor) ? urls.tripadvisor : undefined

    const place: NearbyPlace = {
      locationId,
      name,
      category,
      rating,
      numReviews: count ?? 0,
      lngLat: [lng, lat],
    }
    const webUrl = nonEmptyString(ta?.main)
    if (webUrl !== undefined) place.webUrl = webUrl
    const ratingImageUrl = nonEmptyString(overall?.icon_url)
    if (ratingImageUrl !== undefined) place.ratingImageUrl = ratingImageUrl
    out.push(place)
  }
  return out
}

/**
 * The messages in a Terra error body's `field_errors`, joined with "; ". Accepts a string, an
 * array of strings or `{ message }` objects, or an object of field -> message(s). The shape is
 * undocumented, so anything else gives undefined.
 */
export function parseFieldErrors(body: unknown): string | undefined {
  if (!isRecord(body)) return undefined
  const messages: string[] = []
  const collect = (v: unknown): void => {
    if (typeof v === 'string') {
      if (v.trim() !== '') messages.push(v.trim())
    } else if (Array.isArray(v)) {
      for (const e of v) collect(e)
    } else if (isRecord(v)) {
      if (typeof v.message === 'string') collect(v.message)
      else for (const e of Object.values(v)) collect(e)
    }
  }
  collect(body.field_errors)
  return messages.length > 0 ? messages.join('; ') : undefined
}

export function parseReviewDates(body: unknown): string[] | null {
  if (!isRecord(body) || !Array.isArray(body.data)) return null
  if (body.data.length === 0) return []
  const dates: string[] = []
  for (const review of body.data) {
    if (!isRecord(review)) continue
    for (const field of REVIEW_DATE_FIELDS) {
      const raw = review[field]
      if (typeof raw !== 'string' && typeof raw !== 'number') continue
      const t = new Date(raw).getTime()
      if (Number.isNaN(t)) continue
      dates.push(new Date(t).toISOString())
      break
    }
  }
  return dates.length > 0 ? dates : null
}
