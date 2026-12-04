import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import fc from 'fast-check'
import { runPlacesRequest, type PlacesDeps } from './places-core'
import {
  NEARBY_CATEGORY_ATTRACTIONS,
  NEARBY_CATEGORY_RESTAURANTS,
} from './tripadvisor-constants'

// Property 5: The Places_Function never exceeds its call budget or concurrency cap (RP-D5)
// **Validates: Requirements 3.1, 3.3, 3.6, 3.9**

type FailureKind = '500' | 'throw' | '429' | '401' | '403'

interface Scenario {
  lat: number
  lng: number
  radiusMi: number
  /** Per Nearby item: overlaps a restaurant id (attractions only) and is out of radius. */
  overlap: boolean[]
  outOfRadiusR: boolean[]
  outOfRadiusA: boolean[]
  ratingsR: number[]
  ratingsA: number[]
  latencies: number[]
  failure: { at: number; kind: FailureKind } | null
  maxCalls: number | null
}

const PAGE = 20

const scenarioArb: fc.Arbitrary<Scenario> = fc.record({
  lat: fc.double({ min: -60, max: 60, noNaN: true }),
  lng: fc.double({ min: -170, max: 170, noNaN: true }),
  radiusMi: fc.integer({ min: 5, max: 60 }),
  overlap: fc.array(fc.boolean(), { minLength: PAGE, maxLength: PAGE }),
  outOfRadiusR: fc.array(fc.boolean(), { minLength: PAGE, maxLength: PAGE }),
  outOfRadiusA: fc.array(fc.boolean(), { minLength: PAGE, maxLength: PAGE }),
  ratingsR: fc.array(fc.integer({ min: 10, max: 50 }), { minLength: PAGE, maxLength: PAGE }),
  ratingsA: fc.array(fc.integer({ min: 10, max: 50 }), { minLength: PAGE, maxLength: PAGE }),
  latencies: fc.array(fc.integer({ min: 0, max: 9000 }), { minLength: 24, maxLength: 24 }),
  failure: fc.option(
    fc.record({
      at: fc.integer({ min: 0, max: 21 }),
      kind: fc.constantFrom<FailureKind>('500', 'throw', '429', '401', '403'),
    }),
    { nil: null },
  ),
  maxCalls: fc.option(fc.integer({ min: 0, max: 19 }), { nil: null }),
})

function nearbyBody(
  prefix: string,
  ids: string[],
  ratings: number[],
  outOfRadius: boolean[],
  center: { lat: number; lng: number },
): unknown {
  return {
    data: ids.map((id, i) => ({
      location: {
        id,
        names: [{ name: `${prefix} ${id}`, primary: true }],
        // ~0.01 degree is under 1 mile; 3 degrees of latitude is far outside 60 miles. The
        // per-item 0.0001 step keeps pairs distinct so none is dropped as a shared approximate point.
        coordinates: {
          latitude: center.lat + (outOfRadius[i] ? (center.lat > 0 ? -3 : 3) : 0.01),
          longitude: center.lng + 0.01 + i * 0.0001,
        },
        traveler_ratings: { overall: { rating: (ratings[i] as number) / 10, count: 5 + i * 7 } },
      },
    })),
  }
}

describe('RP-D5: call budget and concurrency cap', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('never exceeds 2 in flight, 20 calls, or starts a call after the deadline', async () => {
    await fc.assert(
      fc.asyncProperty(scenarioArb, async (s) => {
        vi.setSystemTime(1_000_000)
        const center = { lat: s.lat, lng: s.lng }
        const restaurantIds = Array.from({ length: PAGE }, (_, i) => `r${i}`)
        const attractionIds = Array.from({ length: PAGE }, (_, i) =>
          s.overlap[i] ? `r${i}` : `a${i}`,
        )
        const restaurantsBody = nearbyBody('Eatery', restaurantIds, s.ratingsR, s.outOfRadiusR, center)
        const attractionsBody = nearbyBody('Sight', attractionIds, s.ratingsA, s.outOfRadiusA, center)

        let inFlight = 0
        let peak = 0
        let calls = 0
        const startTimes: number[] = []

        const fetchImpl: PlacesDeps['fetchImpl'] = (url, init) => {
          const index = calls++
          startTimes.push(Date.now())
          inFlight++
          peak = Math.max(peak, inFlight)
          const latency = s.latencies[index % s.latencies.length] as number
          return new Promise((resolve, reject) => {
            let settled = false
            const settle = (fn: () => void): void => {
              if (settled) return
              settled = true
              inFlight--
              fn()
            }
            const timer = setTimeout(() => {
              settle(() => {
                if (s.failure !== null && s.failure.at === index) {
                  if (s.failure.kind === 'throw') {
                    reject(new Error('network down'))
                    return
                  }
                  const status = Number(s.failure.kind)
                  resolve({ ok: false, status, json: async () => ({}) })
                  return
                }
                const category = new URL(url).searchParams.get('category')
                const body = url.includes('/locations/nearby')
                  ? category === NEARBY_CATEGORY_RESTAURANTS
                    ? restaurantsBody
                    : category === NEARBY_CATEGORY_ATTRACTIONS
                      ? attractionsBody
                      : { data: [] }
                  : { data: [] }
                resolve({ ok: true, status: 200, json: async () => body })
              })
            }, latency)
            init.signal.addEventListener('abort', () => {
              clearTimeout(timer)
              settle(() => reject(new Error('aborted')))
            })
          })
        }

        const deadline = { atMs: Date.now() + 7000, now: () => Date.now() }
        const deps: PlacesDeps = {
          fetchImpl,
          env: { TRIPADVISOR_API_KEY: 'test-key' },
          deadline,
          ...(s.maxCalls !== null ? { maxCalls: s.maxCalls } : {}),
        }

        let done = false
        let thrown: unknown = null
        const promise = runPlacesRequest({ lat: s.lat, lng: s.lng, radiusMi: s.radiusMi }, deps)
          .then((r) => r)
          .catch((e: unknown) => {
            thrown = e
            return null
          })
          .finally(() => {
            done = true
          })
        for (let guard = 0; !done && guard < 200; guard++) {
          await vi.advanceTimersByTimeAsync(100)
        }
        const result = await promise
        const finishedAt = Date.now()

        expect(thrown).toBeNull()
        expect(result).not.toBeNull()
        expect(peak).toBeLessThanOrEqual(2)
        expect(calls).toBeLessThanOrEqual(20)
        expect(calls).toBe(result?.upstreamCalls)
        if (s.maxCalls !== null) expect(calls).toBeLessThanOrEqual(s.maxCalls)
        for (const t of startTimes) expect(t).toBeLessThan(deadline.atMs)
        // Planned: 12 Nearby box calls + at most 8 reviews calls.
        if (s.failure === null && s.maxCalls === null && finishedAt < deadline.atMs) {
          expect(calls).toBeLessThanOrEqual(20)
          expect(calls).toBeGreaterThanOrEqual(12)
        }
      }),
      { numRuns: 200 },
    )
  }, 60_000)
})
