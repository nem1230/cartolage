import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import handler from './places'

// All data below is invented. The global fetch is stubbed; nothing touches the network.

const START_MS = 2_000_000
const QUERY = 'lat=33.4484&lng=-112.074&radiusMi=30'

const req = (query: string): Request => new Request(`http://localhost/api/places?${query}`)

function nearbyBody(prefix: string): unknown {
  return {
    data: [0, 1, 2].map((i) => ({
      location: {
        id: `${prefix}${i}`,
        names: [{ name: `Sample ${prefix}${i}`, primary: true }],
        coordinates: { latitude: 33.45 + 0.01 * i, longitude: -112.07 },
        traveler_ratings: { overall: { rating: 4 + i * 0.2, count: 50 } },
      },
    })),
  }
}

const jsonOk = (body: unknown): Response =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })

let clock = START_MS

beforeEach(() => {
  clock = START_MS
  vi.spyOn(Date, 'now').mockImplementation(() => clock)
  vi.stubEnv('TRIPADVISOR_API_KEY', 'test-key')
  vi.stubEnv('TRIPADVISOR_REFERER', '')
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('handler: parameter validation (400)', () => {
  const cases: [string, string][] = [
    ['lat', 'lng=-112&radiusMi=30'],
    ['lat', 'lat=abc&lng=-112&radiusMi=30'],
    ['lat', 'lat=91&lng=-112&radiusMi=30'],
    ['lng', 'lat=33&radiusMi=30'],
    ['lng', 'lat=33&lng=181&radiusMi=30'],
    ['radiusMi', 'lat=33&lng=-112'],
    ['radiusMi', 'lat=33&lng=-112&radiusMi=4'],
    ['radiusMi', 'lat=33&lng=-112&radiusMi=61'],
  ]
  it.each(cases)('names %s and makes no upstream call for "%s"', async (name, query) => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const res = await handler(req(query))
    expect(res.status).toBe(400)
    expect(res.headers.get('X-Upstream-Calls')).toBe('0')
    expect(res.headers.get('X-Partial')).toBe('false')
    const body = (await res.json()) as { error: string }
    expect(body.error).toContain(`"${name}"`)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('handler: missing key (503)', () => {
  it.each([undefined, '', '   '])('returns 503 for key %j without calling upstream', async (key) => {
    if (key === undefined) vi.stubEnv('TRIPADVISOR_API_KEY', undefined as unknown as string)
    else vi.stubEnv('TRIPADVISOR_API_KEY', key)
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const res = await handler(req(QUERY))
    expect(res.status).toBe(503)
    expect(res.headers.get('X-Upstream-Calls')).toBe('0')
    expect(res.headers.get('X-Partial')).toBe('false')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('does not return 503 when only the referer is missing, and sends no Referer', async () => {
    vi.stubEnv('TRIPADVISOR_REFERER', undefined as unknown as string)
    const fetchMock = vi.fn(async (url: string | URL | Request, _init?: RequestInit) => {
      const u = String(url)
      return jsonOk(u.includes('/reviews') ? { data: [] } : nearbyBody(u.includes('ATTRACTION') ? 'a' : 'r'))
    })
    vi.stubGlobal('fetch', fetchMock)
    const res = await handler(req(QUERY))
    expect(res.status).toBe(200)
    const init = fetchMock.mock.calls[0]?.[1] as unknown as { headers: Record<string, string> }
    expect(init.headers['X-API-Key']).toBe('test-key')
    expect(Object.keys(init.headers).map((k) => k.toLowerCase())).not.toContain('referer')
  })
})

describe('handler: success headers', () => {
  it('200 with X-Upstream-Calls and X-Partial false', async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const u = String(url)
      return jsonOk(
        u.includes('/reviews')
          ? { data: [{ published_date: '2026-01-02T00:00:00Z' }] }
          : nearbyBody(u.includes('ATTRACTION') ? 'a' : 'r'),
      )
    })
    vi.stubGlobal('fetch', fetchMock)
    const res = await handler(req(QUERY))
    expect(res.status).toBe(200)
    // 12 Nearby box calls + 6 reviews calls (6 distinct places).
    expect(res.headers.get('X-Upstream-Calls')).toBe('18')
    expect(res.headers.get('X-Partial')).toBe('false')
    const body = (await res.json()) as GeoJSON.FeatureCollection
    expect(body.type).toBe('FeatureCollection')
    expect(body.features).toHaveLength(6)
    expect(body.features[0]?.properties?.demo_data).toBe(false)
  })

  it('partial 200 when the deadline passes after the Nearby phase', async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const u = String(url)
      if (fetchMock.mock.calls.length >= 2) clock = START_MS + 7000 // deadline reached once both Nearby calls started
      return jsonOk(nearbyBody(u.includes('ATTRACTION') ? 'a' : 'r'))
    })
    vi.stubGlobal('fetch', fetchMock)
    const res = await handler(req(QUERY))
    expect(res.status).toBe(200)
    expect(res.headers.get('X-Partial')).toBe('true')
    expect(res.headers.get('X-Upstream-Calls')).toBe('2')
    const body = (await res.json()) as GeoJSON.FeatureCollection
    expect(body.features.every((f) => f.properties?.review_dates === null)).toBe(true)
  })
})

describe('handler: upstream failures', () => {
  it('maps an upstream 429 to 429 and stops after the first stop signal', async () => {
    const fetchMock = vi.fn(async () => new Response('{}', { status: 429 }))
    vi.stubGlobal('fetch', fetchMock)
    const res = await handler(req(QUERY))
    expect(res.status).toBe(429)
    expect(res.headers.get('X-Partial')).toBe('false')
    const calls = Number(res.headers.get('X-Upstream-Calls'))
    expect(calls).toBeGreaterThanOrEqual(1)
    expect(calls).toBeLessThanOrEqual(2)
  })

  it.each([401, 403])('maps an upstream %i to 502', async (status) => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status })))
    const res = await handler(req(QUERY))
    expect(res.status).toBe(502)
    expect(res.headers.get('X-Partial')).toBe('false')
    expect(Number(res.headers.get('X-Upstream-Calls'))).toBeGreaterThanOrEqual(1)
  })

  it('maps every Nearby call failing with 500 to 502', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })))
    const res = await handler(req(QUERY))
    expect(res.status).toBe(502)
    expect(res.headers.get('X-Upstream-Calls')).toBe('12')
  })
})

describe('handler: deadline is measured from the start of the request', () => {
  it('a clock advance during validation shortens the first call', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    // First Date.now() is the handler start; every later read is 5000 ms on.
    let reads = 0
    vi.spyOn(Date, 'now').mockImplementation(() => (reads++ === 0 ? START_MS : START_MS + 5000))

    let aborted = false
    const fetchMock = vi.fn(
      (_url: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            aborted = true
            reject(new Error('aborted'))
          })
        }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const pending = handler(req(QUERY))
    await vi.advanceTimersByTimeAsync(1999)
    expect(aborted).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(aborted).toBe(true)
    const res = await pending
    expect(res.status).toBe(502)
  })
})

describe('handler: Terra radius cap', () => {
  const okFetch = () =>
    vi.fn(async (url: string | URL | Request) => {
      const u = String(url)
      return jsonOk(u.includes('/reviews') ? { data: [] } : nearbyBody(u.includes('ATTRACTION') ? 'a' : 'r'))
    })

  it('searches 12 boxes within 5 mi and reports the cap on a 200', async () => {
    const fetchMock = okFetch()
    vi.stubGlobal('fetch', fetchMock)
    const res = await handler(req(QUERY)) // radiusMi=30
    expect(res.status).toBe(200)
    expect(res.headers.get('X-Radius-Clamped')).toBe('true')
    expect(res.headers.get('X-Live-Radius-Mi')).toBe('5')
    const nearby = fetchMock.mock.calls.map((c) => new URL(String(c[0]))).filter((u) => u.pathname.endsWith('/nearby'))
    expect(nearby).toHaveLength(12)
    for (const u of nearby) {
      expect(u.searchParams.has('radius')).toBe(false)
      // 5 mi is about 0.0724 degrees of latitude; with the 1% margin the grid stays under 0.074.
      expect(Math.abs(Number(u.searchParams.get('ne_lat')) - 33.4484)).toBeLessThan(0.074)
      expect(Math.abs(Number(u.searchParams.get('sw_lat')) - 33.4484)).toBeLessThan(0.074)
    }
  })

  it('reports no cap at 5 mi', async () => {
    vi.stubGlobal('fetch', okFetch())
    const res = await handler(req('lat=33.4484&lng=-112.074&radiusMi=5'))
    expect(res.headers.get('X-Radius-Clamped')).toBe('false')
    expect(res.headers.get('X-Live-Radius-Mi')).toBe('5')
  })
})

describe('handler: upstream 400', () => {
  it('maps a 400 on every Nearby call to 502 and logs without the key', async () => {
    vi.stubEnv('TRIPADVISOR_API_KEY', 'invented-key-55aa')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const body = { field_errors: [{ field: 'radius', message: 'sample limit message invented-key-55aa' }] }
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status: 400 })))
    const res = await handler(req(QUERY))
    expect(res.status).toBe(502)
    expect(((await res.json()) as { error: string }).error).toBe('Upstream rejected the search parameters')
    expect(res.headers.get('X-Upstream-Calls')).toBe('12')
    expect(warn).toHaveBeenCalledTimes(12)
    for (const [line] of warn.mock.calls) {
      expect(line).toMatch(/^places: upstream \/api\/locations\/nearby -> 400 field_errors="sample limit message/)
      expect(String(line)).not.toContain('invented-key-55aa')
    }
  })
})

describe('handler: live Terra shapes (regression)', () => {
  it('returns Terra-named places and approximateExcluded in the body', async () => {
    // Invented data: names as { language, value, primary }; one place at the Phoenix centroid.
    const item = (id: string, lat: number, lng: number) => ({
      location: {
        id,
        names: [{ language: 'en', value: `Invented ${id}`, primary: true }],
        coordinates: { latitude: lat, longitude: lng },
        traveler_ratings: { overall: { rating: 4.4, count: 30 } },
      },
    })
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const served = new Set<string>()
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL | Request) => {
        const u = String(url)
        if (u.includes('/reviews')) return jsonOk({ data: [], pagination: { page: 1, size: 5, total_pages: 0, total_elements: 0 } })
        // Only the first box of each category has places.
        const category = new URL(u).searchParams.get('category') ?? ''
        if (served.has(category)) return jsonOk({ data: [] })
        served.add(category)
        return jsonOk(
          u.includes('ATTRACTION')
            ? { data: [item('a1', 33.46, -112.06)] }
            : { data: [item('r1', 33.45, -112.07), item('r2', 33.44838, -112.07404)] },
        )
      }),
    )
    const res = await handler(req(QUERY))
    expect(res.status).toBe(200)
    const body = (await res.json()) as GeoJSON.FeatureCollection & { approximateExcluded: number }
    expect(body.approximateExcluded).toBe(1)
    expect(body.features.map((f) => f.properties?.name)).toEqual(['Invented r1', 'Invented a1'])
  })
})
