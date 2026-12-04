import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import distance from '@turf/distance'
import {
  assembleResponse,
  keepPlaces,
  runPlacesRequest,
  selectReviewCandidates,
  type PlacesDeps,
  type PlacesResult,
  type RequestParams,
} from './places-core'
import type { NearbyPlace } from './tripadvisor'
import {
  NEARBY_CATEGORY_ATTRACTIONS,
  NEARBY_CATEGORY_RESTAURANTS,
} from './tripadvisor-constants'
import { categoryPriorMean } from '../../../src/bayesian'

// All data below is invented. fetchImpl is a mock; nothing touches the network.

const CENTER = { lat: 33.4484, lng: -112.074 }
const PARAMS: RequestParams = { ...CENTER, radiusMi: 30 }
const START_MS = 1_000_000

interface Reply {
  status?: number
  body?: unknown
  latencyMs?: number
  hang?: boolean
  throws?: boolean
}
interface Call {
  url: string
  headers: Record<string, string>
  startedAt: number
  abortedAt: number | null
}

interface SampleItem {
  id: string
  rating: number
  count: number
  lat: number
  lng: number
}

function nearbyBody(items: SampleItem[]): unknown {
  return {
    data: items.map((it) => ({
      location: {
        id: it.id,
        names: [{ name: `Sample ${it.id}`, primary: true }],
        coordinates: { latitude: it.lat, longitude: it.lng },
        traveler_ratings: { overall: { rating: it.rating, count: it.count } },
      },
    })),
  }
}

/** n items near the center, distinct ratings (descending by index step) so ranks are stable. */
function sampleItems(prefix: string, n: number, baseRating: number): SampleItem[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `${prefix}${i}`,
    rating: Math.round((baseRating - i * 0.2) * 10) / 10,
    count: 100,
    lat: CENTER.lat + 0.01 * (i + 1),
    lng: CENTER.lng,
  }))
}

const isNearby = (url: string): boolean => url.includes('/locations/nearby')
const isRestaurants = (url: string): boolean =>
  new URL(url).searchParams.get('category') === NEARBY_CATEGORY_RESTAURANTS
const reviewId = (url: string): string => {
  const m = /\/locations\/([^/]+)\/reviews/.exec(url)
  return decodeURIComponent((m?.[1] as string | undefined) ?? '')
}
const reviewBody = (iso: string): unknown => ({ data: [{ published_date: iso }] })

function makeFetch(respond: (url: string) => Reply): {
  fetchImpl: PlacesDeps['fetchImpl']
  calls: Call[]
} {
  const calls: Call[] = []
  const fetchImpl: PlacesDeps['fetchImpl'] = (url, init) => {
    const call: Call = { url, headers: init.headers, startedAt: Date.now(), abortedAt: null }
    calls.push(call)
    const reply = respond(url)
    return new Promise((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | undefined
      init.signal.addEventListener('abort', () => {
        call.abortedAt = Date.now()
        if (timer !== undefined) clearTimeout(timer)
        reject(new Error('aborted'))
      })
      const finish = (): void => {
        if (reply.throws) {
          reject(new Error('network down'))
          return
        }
        const body = reply.body ?? {}
        resolve({ ok: (reply.status ?? 200) < 400, status: reply.status ?? 200, json: async () => body })
      }
      if (reply.hang) return
      if (reply.latencyMs && reply.latencyMs > 0) timer = setTimeout(finish, reply.latencyMs)
      else finish()
    })
  }
  return { fetchImpl, calls }
}

async function run(
  respond: (url: string) => Reply,
  opts: {
    env?: PlacesDeps['env']
    maxCalls?: number
    deadlineMs?: number
    params?: RequestParams
    log?: (line: string) => void
  } = {},
): Promise<{ result: PlacesResult; calls: Call[]; deadlineAt: number }> {
  const { fetchImpl, calls } = makeFetch(respond)
  const deadlineAt = Date.now() + (opts.deadlineMs ?? 7000)
  const deps: PlacesDeps = {
    fetchImpl,
    env: opts.env ?? { TRIPADVISOR_API_KEY: 'test-key' },
    deadline: { atMs: deadlineAt, now: Date.now },
    ...(opts.maxCalls !== undefined ? { maxCalls: opts.maxCalls } : {}),
    ...(opts.log !== undefined ? { log: opts.log } : {}),
  }
  let done = false
  const promise = runPlacesRequest(opts.params ?? PARAMS, deps).finally(() => {
    done = true
  })
  for (let guard = 0; !done && guard < 1000; guard++) await vi.advanceTimersByTimeAsync(100)
  return { result: await promise, calls, deadlineAt }
}

const FULL = (url: string): Reply => {
  if (isNearby(url)) {
    return {
      body: isRestaurants(url)
        ? nearbyBody(sampleItems('r', 8, 4.8))
        : nearbyBody(sampleItems('a', 8, 4.7)),
    }
  }
  return { body: reviewBody('2026-01-02T00:00:00Z') }
}

function datesOf(result: PlacesResult): Map<string, unknown> {
  const out = new Map<string, unknown>()
  for (const f of result.collection?.features ?? []) {
    const p = f.properties as Record<string, unknown>
    out.set(p.location_id as string, p.review_dates)
  }
  return out
}

describe('runPlacesRequest', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(START_MS)
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('makes 4 Nearby box calls then one reviews call per selected place (max 8); complete run is not partial', async () => {
    const { result, calls } = await run(FULL)
    const nearby = calls.filter((c) => isNearby(c.url))
    const reviews = calls.filter((c) => !isNearby(c.url))
    // 4 Nearby calls fit Terra's burst of 5 search calls.
    expect(nearby).toHaveLength(4)
    const categories = nearby.map((c) => new URL(c.url).searchParams.get('category'))
    // Alternating categories, 2 boxes each.
    expect(categories).toEqual([
      NEARBY_CATEGORY_RESTAURANTS,
      NEARBY_CATEGORY_ATTRACTIONS,
      NEARBY_CATEGORY_RESTAURANTS,
      NEARBY_CATEGORY_ATTRACTIONS,
    ])
    for (const c of nearby) {
      const q = new URL(c.url).searchParams
      for (const k of ['sw_lat', 'sw_lon', 'ne_lat', 'ne_lon']) expect(Number.isFinite(Number(q.get(k)))).toBe(true)
      expect(q.has('radius')).toBe(false)
      expect(q.has('lat')).toBe(false)
      expect(q.get('sort')).toBe('rating,desc')
      expect(q.get('size')).toBe('9')
    }
    expect(reviews).toHaveLength(8) // 16 kept places, capped at 8
    expect(new Set(reviews.map((c) => reviewId(c.url))).size).toBe(8)
    expect(result.status).toBe('ok')
    expect(result.upstreamCalls).toBe(12)
    expect(result.partial).toBe(false)
    expect(result.collection?.features).toHaveLength(16)
  })

  it('sends X-API-Key on every call and Referer only when set and non-empty', async () => {
    const withRef = await run(FULL, {
      env: { TRIPADVISOR_API_KEY: 'test-key', TRIPADVISOR_REFERER: 'https://example.test/' },
    })
    expect(withRef.calls.length).toBeGreaterThan(2)
    for (const c of withRef.calls) {
      expect(c.headers['X-API-Key']).toBe('test-key')
      expect(c.headers.Referer).toBe('https://example.test/')
    }
    for (const env of [
      { TRIPADVISOR_API_KEY: 'test-key', TRIPADVISOR_REFERER: '' },
      { TRIPADVISOR_API_KEY: 'test-key' },
    ]) {
      const r = await run(FULL, { env })
      for (const c of r.calls) {
        expect(c.headers['X-API-Key']).toBe('test-key')
        expect('Referer' in c.headers).toBe(false)
      }
    }
  })

  it('maps 429 on every Nearby call to rate-limited with no reviews calls', async () => {
    const { result, calls } = await run((url) => (isNearby(url) ? { status: 429 } : FULL(url)))
    expect(result.status).toBe('rate-limited')
    expect(result.collection).toBeUndefined()
    expect(calls.filter((c) => !isNearby(c.url))).toHaveLength(0)
    expect(result.upstreamCalls).toBe(calls.length)
  })

  it('keeps the Nearby results that arrived before a 429, as a partial response', async () => {
    // r0 gets 429 while a0 (started alongside it) succeeds; no further Nearby call is made.
    const { result, calls } = await run((url) =>
      isNearby(url) && isRestaurants(url) ? { status: 429 } : FULL(url),
    )
    expect(result.status).toBe('ok')
    expect(result.partial).toBe(true)
    expect(calls.filter((c) => isNearby(c.url))).toHaveLength(2)
    const cats = new Set((result.collection?.features ?? []).map((f) => (f.properties as { category: string }).category))
    expect([...cats]).toEqual(['attractions'])
    // Reviews are outside Terra's search limit, so they still run.
    expect(calls.filter((c) => !isNearby(c.url)).length).toBeGreaterThan(0)
  })

  it('keeps the places when a reviews call gets 429, with null dates and partial', async () => {
    const { result, calls } = await run((url) => (isNearby(url) ? FULL(url) : { status: 429 }))
    expect(result.status).toBe('ok')
    expect(result.partial).toBe(true)
    expect(result.collection?.features).toHaveLength(16)
    for (const v of datesOf(result).values()) expect(v).toBeNull()
    // concurrency 2: at most the two in-flight reviews calls after the 4 Nearby calls
    expect(calls.length).toBeLessThanOrEqual(6)
  })

  it.each([401, 403])('maps %i on a Nearby call to upstream-auth', async (status) => {
    const { result, calls } = await run((url) => (isNearby(url) ? { status } : FULL(url)))
    expect(result.status).toBe('upstream-auth')
    expect(calls.filter((c) => !isNearby(c.url))).toHaveLength(0)
  })

  it('maps 401 on a reviews call to upstream-auth', async () => {
    const { result } = await run((url) => (isNearby(url) ? FULL(url) : { status: 401 }))
    expect(result.status).toBe('upstream-auth')
  })

  it('uses the other category when one Nearby call fails', async () => {
    const { result } = await run((url) =>
      isNearby(url) && isRestaurants(url) ? { status: 500 } : FULL(url),
    )
    expect(result.status).toBe('ok')
    const cats = new Set(
      (result.collection?.features ?? []).map((f) => (f.properties as { category: string }).category),
    )
    expect([...cats]).toEqual(['attractions'])
    expect(result.partial).toBe(false)
  })

  it('returns all-nearby-failed when both Nearby calls fail', async () => {
    const { result, calls } = await run((url) =>
      isNearby(url) ? { throws: true } : FULL(url),
    )
    expect(result.status).toBe('all-nearby-failed')
    expect(calls).toHaveLength(4)
  })

  it('gives review_dates null for a failed reviews call only, and is not partial', async () => {
    let failedId = ''
    const { result } = await run((url) => {
      if (isNearby(url)) return FULL(url)
      if (failedId === '') failedId = reviewId(url)
      return reviewId(url) === failedId ? { status: 500 } : FULL(url)
    })
    expect(result.status).toBe('ok')
    expect(result.partial).toBe(false)
    const dates = datesOf(result)
    expect(dates.get(failedId)).toBeNull()
    const withDates = [...dates.entries()].filter(([, v]) => Array.isArray(v))
    expect(withDates).toHaveLength(7)
    for (const [, v] of withDates) expect(v).toEqual(['2026-01-02T00:00:00.000Z'])
  })

  it('with maxCalls 7 skips only the lowest-ranked reviews calls and is partial', async () => {
    const { result, calls } = await run(FULL, { maxCalls: 7 })
    expect(calls.filter((c) => isNearby(c.url))).toHaveLength(4)
    const reviews = calls.filter((c) => !isNearby(c.url)).map((c) => reviewId(c.url))
    expect(reviews).toHaveLength(3)
    const kept = keepPlaces(
      nearbyPlaces('food', sampleItems('r', 8, 4.8)),
      nearbyPlaces('attractions', sampleItems('a', 8, 4.7)),
      CENTER,
      PARAMS.radiusMi,
    )
    const expectedTop3 = selectReviewCandidates(kept).slice(0, 3).map((p) => p.locationId)
    expect(reviews).toEqual(expectedTop3)
    expect(result.status).toBe('ok')
    expect(result.upstreamCalls).toBe(7)
    expect(result.partial).toBe(true)
    const dates = datesOf(result)
    expect([...dates.values()].filter((v) => Array.isArray(v))).toHaveLength(3)
  })

  it('aborts a single call after 8 s when the deadline is further away', async () => {
    const { result, calls } = await run(
      (url) => (isNearby(url) && isRestaurants(url) ? { hang: true } : FULL(url)),
      { deadlineMs: 60_000 },
    )
    const hung = calls.find((c) => isNearby(c.url) && isRestaurants(c.url)) as Call
    expect(hung.abortedAt).toBe(hung.startedAt + 8000)
    expect(result.status).toBe('ok')
    expect(result.partial).toBe(false)
    const cats = new Set(
      (result.collection?.features ?? []).map((f) => (f.properties as { category: string }).category),
    )
    expect([...cats]).toEqual(['attractions'])
  })

  describe('deadline', () => {
    it('before any Nearby success gives deadline-exceeded with no reviews calls', async () => {
      const { result, calls, deadlineAt } = await run((url) =>
        isNearby(url) ? { hang: true } : FULL(url),
      )
      expect(result.status).toBe('deadline-exceeded')
      expect(calls).toHaveLength(2)
      expect(calls.every((c) => isNearby(c.url))).toBe(true)
      expect(Date.now()).toBe(deadlineAt)
    })

    it('after one Nearby success returns places with review_dates null everywhere and partial true', async () => {
      const { result, calls } = await run((url) => {
        if (!isNearby(url)) return FULL(url)
        return isRestaurants(url)
          ? { latencyMs: 1000, body: nearbyBody(sampleItems('r', 8, 4.8)) }
          : { hang: true }
      })
      expect(result.status).toBe('ok')
      expect(result.partial).toBe(true)
      expect(calls.filter((c) => !isNearby(c.url))).toHaveLength(0)
      const dates = datesOf(result)
      expect(dates.size).toBe(8)
      for (const v of dates.values()) expect(v).toBeNull()
    })

    it('during Phase 2 keeps dates from finished reviews calls and nulls the rest', async () => {
      const slow = new Set<string>()
      let seen = 0
      const { result, calls } = await run((url) => {
        if (isNearby(url)) return FULL(url)
        seen += 1
        if (seen <= 2) return { body: reviewBody('2026-02-03T00:00:00Z') }
        slow.add(reviewId(url))
        return { hang: true }
      })
      expect(result.status).toBe('ok')
      expect(result.partial).toBe(true)
      // 2 finished, then 2 hung until the deadline; the remaining 6 never started.
      expect(calls.filter((c) => !isNearby(c.url))).toHaveLength(4)
      const dates = datesOf(result)
      const arrays = [...dates.entries()].filter(([, v]) => Array.isArray(v))
      expect(arrays).toHaveLength(2)
      for (const [, v] of arrays) expect(v).toEqual(['2026-02-03T00:00:00.000Z'])
      for (const id of slow) expect(dates.get(id)).toBeNull()
      expect([...dates.values()].filter((v) => v === null)).toHaveLength(14)
    })
  })
})

function nearbyPlaces(category: 'food' | 'attractions', items: SampleItem[]): NearbyPlace[] {
  return items.map((it) => ({
    locationId: it.id,
    name: `Sample ${it.id}`,
    category,
    rating: it.rating,
    numReviews: it.count,
    lngLat: [it.lng, it.lat],
  }))
}

function place(
  id: string,
  category: 'food' | 'attractions',
  rating: number,
  numReviews: number,
  lat = CENTER.lat + 0.01,
): NearbyPlace {
  return { locationId: id, name: `Sample ${id}`, category, rating, numReviews, lngLat: [CENTER.lng, lat] }
}

describe('keepPlaces', () => {
  it('drops a place just outside the radius and keeps one just inside', () => {
    const p = place('edge', 'food', 4, 10, CENTER.lat + 0.3)
    const d = distance([CENTER.lng, CENTER.lat], p.lngLat, { units: 'miles' })
    expect(keepPlaces([p], [], CENTER, d + 0.001)).toHaveLength(1)
    expect(keepPlaces([p], [], CENTER, d - 0.001)).toHaveLength(0)
  })

  it('dedupes by locationId keeping the restaurants copy first', () => {
    const r = place('dup', 'food', 4.5, 10)
    const a = { ...place('dup', 'attractions', 3.0, 99), name: 'Other name' }
    const kept = keepPlaces([r], [a, place('only-a', 'attractions', 4, 5)], CENTER, 30)
    expect(kept.map((p) => p.locationId)).toEqual(['dup', 'only-a'])
    expect(kept[0]?.name).toBe('Sample dup')
    expect(kept[0]?.rating).toBe(4.5)
  })

  it('maps category by source list', () => {
    // Deliberately wrong input categories: the source list decides.
    const kept = keepPlaces(
      [place('x', 'attractions', 4, 5)],
      [place('y', 'food', 4, 5)],
      CENTER,
      30,
    )
    expect(kept.map((p) => [p.locationId, p.category])).toEqual([
      ['x', 'food'],
      ['y', 'attractions'],
    ])
  })
})

describe('selectReviewCandidates', () => {
  it('caps at 8 (12 Nearby + 8 reviews = the 20-call budget)', () => {
    const places = Array.from({ length: 15 }, (_, i) => place(`p${i}`, 'food', 3 + i * 0.1, 50))
    expect(selectReviewCandidates(places)).toHaveLength(8)
    expect(selectReviewCandidates(places, 3)).toHaveLength(3)
  })

  it('ranks the better Bayesian rating first and breaks ties by locationId ascending', () => {
    const places = [
      place('b', 'food', 4, 40),
      place('a', 'food', 4, 40),
      place('z', 'food', 4.9, 40),
    ]
    expect(selectReviewCandidates(places).map((p) => p.locationId)).toEqual(['z', 'a', 'b'])
  })

  it('works with only one category present; an absent category has the 3.5 prior', () => {
    const places = [place('f1', 'food', 4.5, 30), place('f2', 'food', 4.1, 30)]
    expect(selectReviewCandidates(places).map((p) => p.locationId)).toEqual(['f1', 'f2'])
    expect(categoryPriorMean(places, 'attractions')).toBe(3.5)
  })
})

describe('assembleResponse', () => {
  it('sets demo_data false, sequential ids, and null review_dates when absent', () => {
    const fc = assembleResponse([place('p', 'food', 4, 5), place('q', 'attractions', 4, 5)], new Map())
    expect(fc.features.map((f) => f.id)).toEqual([1, 2])
    for (const f of fc.features) {
      const props = f.properties as Record<string, unknown>
      expect(props.demo_data).toBe(false)
      expect(props.review_dates).toBeNull()
    }
  })
})

describe('runPlacesRequest: radius cap, upstream 400, and logging', () => {
  // An invented key; the test checks it never reaches a log line.
  const KEY = 'invented-key-7f3a9c'
  const LIMIT_MESSAGE = '`radius` cannot be greater than 5.0 MI'

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(START_MS)
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it.each([
    [30, 3, true],
    [3, 3, false],
  ])('requested %i mi: boxes span %i mi each way, clamped %s', async (radiusMi, sent, clamped) => {
    const { result, calls } = await run(FULL, { params: { ...CENTER, radiusMi } })
    const qs = calls.filter((x) => isNearby(x.url)).map((c) => new URL(c.url).searchParams)
    const north = Math.max(...qs.map((q) => Number(q.get('ne_lat'))))
    const east = Math.max(...qs.map((q) => Number(q.get('ne_lon'))))
    const toNorth = distance([CENTER.lng, CENTER.lat], [CENTER.lng, north], { units: 'miles' })
    const toEast = distance([CENTER.lng, CENTER.lat], [east, CENTER.lat], { units: 'miles' })
    expect(toNorth).toBeGreaterThanOrEqual(sent)
    expect(toNorth).toBeLessThan(sent * 1.02)
    expect(toEast).toBeGreaterThanOrEqual(sent)
    expect(toEast).toBeLessThan(sent * 1.02)
    expect(result.liveRadiusMi).toBe(sent)
    expect(result.radiusClamped).toBe(clamped)
  })

  it('maps a 400 on both Nearby calls to upstream-bad-request and logs one line per call', async () => {
    const lines: string[] = []
    const { result, calls } = await run(
      (url) => (isNearby(url) ? { status: 400, body: { field_errors: [{ field: 'radius', message: LIMIT_MESSAGE }] } } : FULL(url)),
      { log: (l) => lines.push(l) },
    )
    expect(result.status).toBe('upstream-bad-request')
    expect(result.collection).toBeUndefined()
    expect(calls).toHaveLength(4)
    expect(lines).toHaveLength(4)
    for (const line of lines) {
      expect(line).toBe(`places: upstream /api/locations/nearby -> 400 field_errors="${LIMIT_MESSAGE}"`)
    }
  })

  it('keeps the other category when only one Nearby call gets a 400', async () => {
    const { result } = await run((url) =>
      isNearby(url) && isRestaurants(url) ? { status: 400, body: {} } : FULL(url),
    )
    expect(result.status).toBe('ok')
  })

  it('logs path and status for other failures, with the location id masked', async () => {
    const lines: string[] = []
    await run((url) => (isNearby(url) ? FULL(url) : { status: 500 }), { log: (l) => lines.push(l) })
    const failures = lines.filter((l) => l.startsWith('places: upstream'))
    expect(failures).toHaveLength(8)
    for (const line of failures) expect(line).toBe('places: upstream /api/locations/{id}/reviews -> 500')
  })

  it('never logs the key, headers, query string, or a full body', async () => {
    const lines: string[] = []
    const longTail = 'x'.repeat(500)
    const body = {
      field_errors: { radius: `${LIMIT_MESSAGE} (key ${KEY}) ${longTail}` },
      other: 'Sample body text that must stay out of logs',
    }
    await run((url) => (isNearby(url) ? { status: 400, body } : FULL(url)), {
      env: { TRIPADVISOR_API_KEY: KEY, TRIPADVISOR_REFERER: 'https://example.test/' },
      log: (l) => lines.push(l),
    })
    expect(lines).toHaveLength(4)
    for (const line of lines) {
      expect(line).not.toContain(KEY)
      expect(line).not.toContain('X-API-Key')
      expect(line).not.toContain('example.test')
      expect(line).not.toContain('?')
      expect(line).not.toContain('Sample body text')
      expect(line).not.toContain('\n')
      const message = /field_errors="([^"]*)"/.exec(line)?.[1] ?? ''
      expect(message.length).toBe(200)
      expect(message.startsWith(LIMIT_MESSAGE)).toBe(true)
    }
  })
})

describe('runPlacesRequest: live Terra shapes (regression)', () => {
  // Invented data in Terra's shapes: names as { language, value, primary }, the Phoenix centroid
  // for approximately geocoded places, and the empty reviews page with pagination.
  const CENTROID = { lat: 33.44838, lng: -112.07404 }
  const terraItem = (id: string, lat: number, lng: number) => ({
    location: {
      id,
      names: [
        { language: 'es', value: `Muestra ${id}`, primary: false },
        { language: 'en', value: `Invented ${id}`, primary: true },
      ],
      coordinates: { latitude: lat, longitude: lng },
      traveler_ratings: { overall: { rating: 4.2, count: 40 } },
    },
  })
  const EMPTY_REVIEWS = { data: [], pagination: { page: 1, size: 5, total_pages: 0, total_elements: 0 } }

  /**
   * First box of each category only (the others are empty). Restaurants: 3 precise, 1 at the
   * centroid, 3 sharing one pair. Attractions: 2 precise.
   */
  const isFirstBox = (url: string): boolean => {
    const q = new URL(url).searchParams
    return Number(q.get('sw_lon')) < CENTER.lng - 0.01 // the west box of the 2 x 1 grid
  }
  const respond = (url: string): Reply => {
    if (!isNearby(url)) return { body: url.includes('/r0/') ? EMPTY_REVIEWS : reviewBody('2026-01-02T00:00:00Z') }
    if (!isFirstBox(url)) return { body: { data: [] } }
    if (!isRestaurants(url)) {
      return { body: { data: [terraItem('a0', 33.47, -112.05), terraItem('a1', 33.48, -112.04)] } }
    }
    return {
      body: {
        data: [
          terraItem('r0', 33.46, -112.06),
          terraItem('r1', 33.465, -112.061),
          terraItem('r2', 33.47, -112.062),
          terraItem('rc', CENTROID.lat, CENTROID.lng),
          terraItem('s0', 33.5, -112.0),
          terraItem('s1', 33.5, -112.0),
          terraItem('s2', 33.5, -112.0),
        ],
      },
    }
  }

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(START_MS)
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('keeps places named with value, drops approximate ones, and counts them', async () => {
    const { result } = await run(respond, { params: { ...CENTER, radiusMi: 5 } })
    expect(result.status).toBe('ok')
    const features = result.collection?.features ?? []
    expect(features.map((f) => f.properties?.location_id)).toEqual(['r0', 'r1', 'r2', 'a0', 'a1'])
    expect(features[0]?.properties?.name).toBe('Invented r0')
    expect(result.collection?.approximateExcluded).toBe(4)
  })

  it('reports approximateExcluded 0 when nothing is approximate', async () => {
    const { result } = await run(FULL)
    expect(result.collection?.approximateExcluded).toBe(0)
  })

  it('gives [] review dates for the empty reviews page', async () => {
    const { result } = await run(respond, { params: { ...CENTER, radiusMi: 5 } })
    expect(datesOf(result).get('r0')).toEqual([])
    expect(datesOf(result).get('r1')).toEqual(['2026-01-02T00:00:00.000Z'])
  })

  it('logs one count line per Nearby search and one per reviews call without dates, nothing else', async () => {
    const lines: string[] = []
    await run(respond, { params: { ...CENTER, radiusMi: 5 }, log: (l) => lines.push(l) })
    const empty = (cat: string) => `places: nearby ${cat} returned 0, parsed 0, approximate 0`
    expect(lines).toEqual([
      `places: nearby ${NEARBY_CATEGORY_RESTAURANTS} returned 7, parsed 7, approximate 4`,
      `places: nearby ${NEARBY_CATEGORY_ATTRACTIONS} returned 2, parsed 2, approximate 0`,
      empty(NEARBY_CATEGORY_RESTAURANTS),
      empty(NEARBY_CATEGORY_ATTRACTIONS),
      'places: reviews returned 0 reviews, no dates',
    ])
  })

  it('logs no key, place names, or ids', async () => {
    const lines: string[] = []
    const noDates = (url: string): Reply =>
      isNearby(url) ? respond(url) : { body: { data: [{ text: 'Invented review text', rating: 5 }] } }
    await run(noDates, {
      params: { ...CENTER, radiusMi: 5 },
      env: { TRIPADVISOR_API_KEY: 'invented-key-91e2' },
      log: (l) => lines.push(l),
    })
    expect(lines).toContain('places: reviews returned 1 reviews, no dates')
    for (const line of lines) {
      expect(line).not.toMatch(/invented-key|Invented|Muestra|review text|\b[ras][0-9c]\b/)
    }
  })
})
