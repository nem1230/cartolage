// Pure Terra request and response shapes. No network calls, no src/ imports.
import { REVIEW_DATE_FIELDS } from './tripadvisor-constants'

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
  | { kind: 'http-error'; status: number }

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

export function buildNearbyUrl(
  params: { lat: number; lng: number; radiusMi: number },
  category: string,
): string {
  const { lat, lng, radiusMi } = params
  return (
    `${TERRA_BASE_URL}/locations/nearby?lat=${lat}&lon=${lng}&radius=${radiusMi}` +
    `&unit=MI&category=${category}&sort=rating&size=20`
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

function pickName(names: unknown): string | undefined {
  if (!Array.isArray(names)) return undefined
  const entries = names.filter(isRecord)
  const primary = entries.find((n) => n.primary === true && nonEmptyString(n.name))
  const chosen = primary ?? entries.find((n) => nonEmptyString(n.name))
  return chosen ? nonEmptyString(chosen.name) : undefined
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
