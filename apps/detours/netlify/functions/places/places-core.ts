// Pure core of the places function: parsing, filtering, selection, and the two phases,
// all over an injected fetchImpl. The only import from src/ is the shared Bayesian formula.
import distance from '@turf/distance'
import { bayesianRating, categoryPriorMean } from '../../../src/bayesian'
import {
  createCallBudget,
  runBudgeted,
  type BudgetedTask,
  type Deadline,
  type Failed,
  type Skipped,
} from './call-budget'
import {
  buildNearbyBoxUrl,
  buildReviewsUrl,
  buildUpstreamHeaders,
  dataItemCount,
  excludeApproximate,
  liveRadiusMi,
  nearbyBoxes,
  parseFieldErrors,
  parseNearbyResponse,
  parseReviewDates,
  type Category,
  type NearbyPlace,
  type UpstreamOutcome,
} from './tripadvisor'
import {
  NEARBY_CATEGORY_ATTRACTIONS,
  NEARBY_CATEGORY_RESTAURANTS,
} from './tripadvisor-constants'
import { formatNearbySummary, formatReviewsWithoutDates, formatUpstreamFailure } from './upstream-log'

export interface RequestParams {
  lat: number
  lng: number
  radiusMi: number
}

/** A NearbyPlace after keepPlaces: in radius, deduped. */
export type Place = NearbyPlace

export type PlacesStatus =
  | 'ok'
  | 'rate-limited'
  | 'upstream-auth'
  /** No Nearby call succeeded and at least one was rejected with HTTP 400. */
  | 'upstream-bad-request'
  | 'all-nearby-failed'
  | 'deadline-exceeded'

/** The response body: GeoJSON plus a foreign member counting the places dropped as approximate. */
export type PlacesCollection = GeoJSON.FeatureCollection<GeoJSON.Point> & {
  /** Places dropped because Terra placed them at an approximate point (see excludeApproximate). */
  approximateExcluded: number
}

export interface PlacesResult {
  status: PlacesStatus
  /** Present only when status is 'ok'. */
  collection?: PlacesCollection
  upstreamCalls: number
  /** True only for status 'ok' with the deadline reached, budget-skipped reviews, or a 429 mid-plan. */
  partial: boolean
  /** Radius sent to the Nearby search, in miles (the request's, capped at Terra's limit). */
  liveRadiusMi: number
  /** True when `liveRadiusMi` is smaller than the requested radius. */
  radiusClamped: boolean
}

export interface PlacesDeps {
  fetchImpl: (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<{
    ok: boolean
    status: number
    json(): Promise<unknown>
  }>
  env: { TRIPADVISOR_API_KEY?: string; TRIPADVISOR_REFERER?: string }
  deadline: Deadline
  maxCalls?: number
  /** Receives one line per non-OK upstream response. See `upstream-log.ts` for what it holds. */
  log?: (line: string) => void
}

const CONCURRENCY = 2
const TIMEOUT_MS = 8000
// 4 Nearby calls + 8 reviews calls = 12 planned, under the Call_Budget of 20. Reviews are not in
// Terra's 1-per-second search limit.
const MAX_REVIEW_CANDIDATES = 8
const BAYESIAN_CONFIDENCE = 20

export function validateParams(
  query: Record<string, unknown>,
): RequestParams | { error: string } {
  const read = (name: string, min: number, max: number): number | { error: string } => {
    const raw = query[name]
    const n =
      typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN
    if (!Number.isFinite(n) || n < min || n > max) {
      return { error: `Invalid parameter "${name}": expected a number in [${min}, ${max}]` }
    }
    return n
  }
  const lat = read('lat', -90, 90)
  if (typeof lat !== 'number') return lat
  const lng = read('lng', -180, 180)
  if (typeof lng !== 'number') return lng
  const radiusMi = read('radiusMi', 1, 60)
  if (typeof radiusMi !== 'number') return radiusMi
  return { lat, lng, radiusMi }
}

export function keepPlaces(
  restaurants: NearbyPlace[],
  attractions: NearbyPlace[],
  center: { lat: number; lng: number },
  radiusMi: number,
): Place[] {
  const seen = new Set<string>()
  const kept: Place[] = []
  const consume = (list: NearbyPlace[], category: Category): void => {
    for (const p of list) {
      const d = distance([center.lng, center.lat], p.lngLat, { units: 'miles' })
      if (d > radiusMi) continue
      if (seen.has(p.locationId)) continue
      seen.add(p.locationId)
      kept.push({ ...p, category })
    }
  }
  consume(restaurants, 'food')
  consume(attractions, 'attractions')
  return kept
}

export function selectReviewCandidates(places: readonly Place[], max = MAX_REVIEW_CANDIDATES): Place[] {
  const priors: Record<Category, number> = {
    food: categoryPriorMean(places, 'food'),
    attractions: categoryPriorMean(places, 'attractions'),
  }
  const scored = places.map((p) => ({
    p,
    score: bayesianRating(p.rating, p.numReviews, priors[p.category], BAYESIAN_CONFIDENCE),
  }))
  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    return a.p.locationId < b.p.locationId ? -1 : a.p.locationId > b.p.locationId ? 1 : 0
  })
  return scored.slice(0, max).map((s) => s.p)
}

export function assembleResponse(
  places: readonly Place[],
  reviewDatesById: ReadonlyMap<string, string[] | null> | Record<string, string[] | null>,
): GeoJSON.FeatureCollection<GeoJSON.Point> {
  const lookup = (id: string): string[] | null => {
    const v =
      reviewDatesById instanceof Map
        ? reviewDatesById.get(id)
        : Object.prototype.hasOwnProperty.call(reviewDatesById, id)
          ? (reviewDatesById as Record<string, string[] | null>)[id]
          : undefined
    return v ?? null
  }
  return {
    type: 'FeatureCollection',
    features: places.map((p, i) => {
      const properties: Record<string, unknown> = {
        location_id: p.locationId,
        name: p.name,
        category: p.category,
        rating: p.rating,
        num_reviews: p.numReviews,
        review_dates: lookup(p.locationId),
        demo_data: false,
      }
      if (p.webUrl !== undefined) properties.web_url = p.webUrl
      if (p.ratingImageUrl !== undefined) properties.rating_image_url = p.ratingImageUrl
      return {
        type: 'Feature',
        id: i + 1,
        geometry: { type: 'Point', coordinates: [p.lngLat[0], p.lngLat[1]] },
        properties,
      }
    }),
  }
}

type TaskResult = UpstreamOutcome | Failed | Skipped

function isOutcome(r: TaskResult): r is UpstreamOutcome {
  return 'kind' in r
}

function isOk(r: TaskResult): r is { kind: 'ok'; body: unknown } {
  return isOutcome(r) && r.kind === 'ok'
}

function shouldStop(r: UpstreamOutcome | Failed): boolean {
  return (
    'kind' in r &&
    r.kind === 'http-error' &&
    (r.status === 429 || r.status === 401 || r.status === 403)
  )
}

export async function runPlacesRequest(
  params: RequestParams,
  deps: PlacesDeps,
): Promise<PlacesResult> {
  const { fetchImpl, env, deadline, maxCalls = 20, log } = deps
  const budget = createCallBudget(maxCalls)
  const headers = buildUpstreamHeaders(env)
  const searchRadiusMi = liveRadiusMi(params.radiusMi)
  const radiusInfo = { liveRadiusMi: searchRadiusMi, radiusClamped: searchRadiusMi < params.radiusMi }

  const makeTask = (url: string): BudgetedTask<UpstreamOutcome> => ({
    async run(signal) {
      const res = await fetchImpl(url, { headers, signal })
      if (res.ok) return { kind: 'ok', body: await res.json() }
      let fieldErrors: string | undefined
      if (res.status === 400) {
        try {
          fieldErrors = parseFieldErrors(await res.json())
        } catch {
          fieldErrors = undefined
        }
      }
      log?.(formatUpstreamFailure({ url, status: res.status, fieldErrors }, [env.TRIPADVISOR_API_KEY]))
      return fieldErrors === undefined
        ? { kind: 'http-error', status: res.status }
        : { kind: 'http-error', status: res.status, fieldErrors }
    },
  })
  const runOpts = { concurrency: CONCURRENCY, timeoutMs: TIMEOUT_MS, budget, deadline, shouldStop }

  const stopStatus = (stopResult: UpstreamOutcome | Failed | null): PlacesStatus =>
    stopResult !== null && 'kind' in stopResult && stopResult.kind === 'http-error' && stopResult.status === 429
      ? 'rate-limited'
      : 'upstream-auth'
  const fail = (status: PlacesStatus): PlacesResult => ({
    status,
    upstreamCalls: budget.used,
    partial: false,
    ...radiusInfo,
  })

  // Phase 1: one Nearby box search per grid box and category, alternating categories so a
  // deadline or rate-limit cut still leaves both partly covered.
  const searches: { category: Category; terraCategory: string; url: string }[] = []
  for (const box of nearbyBoxes(params)) {
    searches.push({ category: 'food', terraCategory: NEARBY_CATEGORY_RESTAURANTS, url: buildNearbyBoxUrl(box, NEARBY_CATEGORY_RESTAURANTS) })
    searches.push({ category: 'attractions', terraCategory: NEARBY_CATEGORY_ATTRACTIONS, url: buildNearbyBoxUrl(box, NEARBY_CATEGORY_ATTRACTIONS) })
  }
  const phase1 = await runBudgeted<UpstreamOutcome>(
    searches.map((s) => makeTask(s.url)),
    runOpts,
  )
  const results = phase1.results as TaskResult[]
  // A 429 after some Nearby results keeps them (partial). A 429 with nothing yet, or 401/403 at
  // any point, fails the request.
  let rateLimited = false
  if (phase1.stoppedBy === 'shouldStop') {
    const status = stopStatus(phase1.stopResult)
    if (status !== 'rate-limited' || !results.some(isOk)) return fail(status)
    rateLimited = true
  }

  if (!results.some(isOk)) {
    if (phase1.stoppedBy === 'deadline') return fail('deadline-exceeded')
    const badRequest = results.some((r) => isOutcome(r) && r.kind === 'http-error' && r.status === 400)
    return fail(badRequest ? 'upstream-bad-request' : 'all-nearby-failed')
  }

  let approximateExcluded = 0
  const restaurants: NearbyPlace[] = []
  const attractions: NearbyPlace[] = []
  results.forEach((r, i) => {
    if (!isOk(r)) return
    const search = searches[i] as (typeof searches)[number]
    const parsed = parseNearbyResponse(r.body, search.category)
    const { kept: precise, excluded } = excludeApproximate(parsed)
    approximateExcluded += excluded
    log?.(
      formatNearbySummary(search.terraCategory, {
        returned: dataItemCount(r.body),
        parsed: parsed.length,
        approximate: excluded,
      }),
    )
    ;(search.category === 'food' ? restaurants : attractions).push(...precise)
  })

  const kept = keepPlaces(restaurants, attractions, params, params.radiusMi)
  let deadlineReached = phase1.stoppedBy === 'deadline'
  let budgetSkipped = false
  const reviewDatesById = new Map<string, string[] | null>()

  // Phase 2: reviews for the top candidates, unless the deadline already fired.
  if (!deadlineReached) {
    const candidates = selectReviewCandidates(kept)
    const phase2 = await runBudgeted<UpstreamOutcome>(
      candidates.map((p) => makeTask(buildReviewsUrl(p.locationId))),
      runOpts,
    )
    if (phase2.stoppedBy === 'shouldStop') {
      // 401/403 fails; 429 keeps the places, with null dates where reviews did not arrive.
      const status = stopStatus(phase2.stopResult)
      if (status !== 'rate-limited') return fail(status)
      rateLimited = true
    }
    if (phase2.stoppedBy === 'deadline') deadlineReached = true
    phase2.results.forEach((r, i) => {
      const id = (candidates[i] as Place).locationId
      if (isOk(r)) {
        const dates = parseReviewDates(r.body)
        if (dates === null || dates.length === 0) log?.(formatReviewsWithoutDates(dataItemCount(r.body)))
        reviewDatesById.set(id, dates)
      } else {
        reviewDatesById.set(id, null)
        if ('skipped' in r && r.cause === 'budget') budgetSkipped = true
      }
    })
  }

  return {
    status: 'ok',
    collection: { ...assembleResponse(kept, reviewDatesById), approximateExcluded },
    upstreamCalls: budget.used,
    partial: deadlineReached || budgetSkipped || rateLimited,
    ...radiusInfo,
  }
}
