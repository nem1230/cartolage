import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  TERRA_BASE_URL,
  buildNearbyUrl,
  buildReviewsUrl,
  buildUpstreamHeaders,
  liveRadiusMi,
  parseFieldErrors,
  parseNearbyResponse,
  parseReviewDates,
} from './tripadvisor'
import {
  NEARBY_CATEGORY_ATTRACTIONS,
  NEARBY_CATEGORY_RESTAURANTS,
  REVIEW_DATE_FIELDS,
  TERRA_MAX_RADIUS_MI,
} from './tripadvisor-constants'

// Invented Terra-shaped fields.
const fields = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: 'loc-1',
  names: [
    { name: 'Second Name', primary: false },
    { name: 'Sample Cafe', primary: true },
  ],
  coordinates: { latitude: 33.45, longitude: -112.07 },
  traveler_ratings: {
    overall: { rating: 4.5, count: 120, icon_url: 'https://example.test/bubbles/45.svg' },
  },
  urls: { tripadvisor: { main: 'https://example.test/loc-1' } },
  ...over,
})
const wrapped = (over: Record<string, unknown> = {}) => ({ location: fields(over) })
const parse = (...items: unknown[]) => parseNearbyResponse({ data: items }, 'food')

describe('parseNearbyResponse', () => {
  it('gives the same place for wrapped and flat items', () => {
    const a = parse(wrapped())
    const b = parse(fields())
    expect(a).toEqual(b)
    expect(a).toEqual([
      {
        locationId: 'loc-1',
        name: 'Sample Cafe',
        category: 'food',
        rating: 4.5,
        numReviews: 120,
        lngLat: [-112.07, 33.45],
        webUrl: 'https://example.test/loc-1',
        ratingImageUrl: 'https://example.test/bubbles/45.svg',
      },
    ])
  })

  it('picks the primary name, else the first', () => {
    expect(parse(fields())[0]?.name).toBe('Sample Cafe')
    const names = [{ name: 'First' }, { name: 'Other' }]
    expect(parse(fields({ names }))[0]?.name).toBe('First')
  })

  it('skips items missing id, name, coordinates, or rating', () => {
    const noCoords = fields()
    delete noCoords.coordinates
    const cases = [
      fields({ id: undefined }),
      fields({ names: [] }),
      noCoords,
      fields({ coordinates: { latitude: Number.NaN, longitude: -112 } }),
      fields({ coordinates: { latitude: 33, longitude: Number.POSITIVE_INFINITY } }),
      fields({ coordinates: { latitude: 91, longitude: -112 } }),
      fields({ coordinates: { latitude: 33, longitude: -181 } }),
      fields({ traveler_ratings: { overall: { count: 3 } } }),
    ]
    for (const c of cases) expect(parse(c)).toEqual([])
    expect(parse(...cases, fields({ id: 'ok' }))).toHaveLength(1)
  })

  it('turns a missing count into 0', () => {
    const tr = { overall: { rating: 3 } }
    const [p] = parse(fields({ traveler_ratings: tr }))
    expect(p?.numReviews).toBe(0)
    expect(p?.ratingImageUrl).toBeUndefined()
  })

  it('returns [] when data is not an array', () => {
    expect(parseNearbyResponse({ data: 'nope' }, 'food')).toEqual([])
    expect(parseNearbyResponse({}, 'food')).toEqual([])
    expect(parseNearbyResponse(null, 'food')).toEqual([])
  })
})

describe('parseReviewDates', () => {
  it('uses the first parseable field per review', () => {
    const body = {
      data: [
        { published_date: '2026-03-01T00:00:00Z', created_at: '2020-01-01T00:00:00Z' },
        { published_date: 'not a date', publishedDate: '2026-02-01T00:00:00Z' },
      ],
    }
    expect(parseReviewDates(body)).toEqual([
      '2026-03-01T00:00:00.000Z',
      '2026-02-01T00:00:00.000Z',
    ])
  })

  it('returns [] for zero reviews', () => {
    expect(parseReviewDates({ data: [] })).toEqual([])
  })

  it('returns null when no review has a parseable date or the body is malformed', () => {
    expect(parseReviewDates({ data: [{ published_date: 'x' }, {}] })).toBeNull()
    expect(parseReviewDates({ data: 'bad' })).toBeNull()
    expect(parseReviewDates(null)).toBeNull()
    expect(parseReviewDates('bad')).toBeNull()
  })
})

describe('URL builders', () => {
  it('builds the Nearby URL', () => {
    expect(
      buildNearbyUrl({ lat: 33.4484, lng: -112.074, radiusMi: 4 }, NEARBY_CATEGORY_RESTAURANTS),
    ).toBe(
      `${TERRA_BASE_URL}/locations/nearby?lat=33.4484&lon=-112.074&radius=4` +
        `&unit=MI&category=${NEARBY_CATEGORY_RESTAURANTS}&sort=rating&size=20`,
    )
  })

  it('caps the Nearby radius at Terra\'s 5 mi limit', () => {
    expect(TERRA_MAX_RADIUS_MI).toBe(5)
    const cases: [number, number][] = [
      [2.5, 2.5],
      [5, 5],
      [5.01, 5],
      [25, 5],
      [60, 5],
    ]
    for (const [requested, sent] of cases) {
      expect(liveRadiusMi(requested)).toBe(sent)
      const url = new URL(buildNearbyUrl({ lat: 33.4484, lng: -112.074, radiusMi: requested }, NEARBY_CATEGORY_ATTRACTIONS))
      expect(url.searchParams.get('radius')).toBe(String(sent))
      expect(url.searchParams.get('unit')).toBe('MI')
    }
  })

  it('builds the reviews URL with an encoded id', () => {
    expect(buildReviewsUrl('123')).toBe('https://terra.tripadvisor.com/api/locations/123/reviews?size=5')
    expect(buildReviewsUrl('a/b c')).toBe(`${TERRA_BASE_URL}/locations/a%2Fb%20c/reviews?size=5`)
  })
})

describe('parseFieldErrors', () => {
  // Invented messages in the shapes the parser accepts.
  it('reads a string, an array, or a field map', () => {
    expect(parseFieldErrors({ field_errors: 'sample limit message' })).toBe('sample limit message')
    expect(
      parseFieldErrors({ field_errors: [{ field: 'radius', message: 'too big' }, 'other problem'] }),
    ).toBe('too big; other problem')
    expect(parseFieldErrors({ field_errors: { radius: ['too big'], unit: 'bad unit' } })).toBe(
      'too big; bad unit',
    )
  })

  it('gives undefined without usable field_errors', () => {
    for (const body of [null, 'x', {}, { field_errors: [] }, { field_errors: 7 }, { field_errors: '  ' }]) {
      expect(parseFieldErrors(body)).toBeUndefined()
    }
  })
})

describe('buildUpstreamHeaders', () => {
  const key = 'test-key-not-real'
  it('adds Referer only when set and non-empty', () => {
    expect(buildUpstreamHeaders({ TRIPADVISOR_API_KEY: key, TRIPADVISOR_REFERER: 'https://example.test' })).toEqual({
      'X-API-Key': key,
      Accept: 'application/json',
      Referer: 'https://example.test',
    })
    for (const env of [
      { TRIPADVISOR_API_KEY: key, TRIPADVISOR_REFERER: '' },
      { TRIPADVISOR_API_KEY: key },
    ]) {
      expect(buildUpstreamHeaders(env)).toEqual({ 'X-API-Key': key, Accept: 'application/json' })
    }
  })
})

describe('tripadvisor-constants.ts is the only definition site', () => {
  it('no other module defines the category values or date field list', () => {
    const dir = dirname(fileURLToPath(import.meta.url))
    const sources = readdirSync(dir).filter(
      (f) => /\.ts$/.test(f) && !/\.test\./.test(f) && f !== 'tripadvisor-constants.ts',
    )
    expect(sources).toContain('tripadvisor.ts')
    const literals = [
      NEARBY_CATEGORY_RESTAURANTS,
      NEARBY_CATEGORY_ATTRACTIONS,
      ...REVIEW_DATE_FIELDS,
    ]
    for (const file of sources) {
      const text = readFileSync(join(dir, file), 'utf8')
      for (const lit of literals) {
        expect(text, `${file} contains '${lit}'`).not.toMatch(new RegExp(`['"\`]${lit}['"\`]`))
      }
    }
    const own = readFileSync(join(dir, 'tripadvisor-constants.ts'), 'utf8')
    for (const lit of literals) expect(own).toContain(`'${lit}'`)
  })
})
