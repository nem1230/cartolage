import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  TERRA_BASE_URL,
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
} from './tripadvisor'
import {
  NEARBY_CATEGORY_ATTRACTIONS,
  NEARBY_CATEGORY_RESTAURANTS,
  APPROXIMATE_CENTROID_LNGLAT,
  PLACES_PER_BOX,
  REVIEW_DATE_FIELDS,
  SEARCH_GRID_COLS,
  SEARCH_GRID_ROWS,
  LIVE_MAX_RADIUS_MI,
  TERRA_MAX_BOX_KM2,
  TERRA_MAX_RADIUS_MI,
} from './tripadvisor-constants'
import { boxAreaKm2 } from './search-tiles'
import type { NearbyPlace } from './tripadvisor'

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

describe('parseNearbyResponse: Terra name shape (regression)', () => {
  // Terra's shape: { language, value, primary }. Invented names.
  it('reads value, preferring the primary entry', () => {
    const names = [
      { language: 'es', value: 'Cafe de Muestra', primary: false },
      { language: 'en', value: 'Sample Corner Cafe', primary: true },
    ]
    expect(parse(fields({ names }))[0]?.name).toBe('Sample Corner Cafe')
  })

  it('uses the first entry with a value when none is primary, and keeps the place', () => {
    const names = [{ language: 'en', value: '' }, { language: 'en', value: 'Invented Diner' }]
    const out = parse(fields({ names }))
    expect(out).toHaveLength(1)
    expect(out[0]?.name).toBe('Invented Diner')
  })

  it('prefers value over name, and falls back to name', () => {
    expect(parse(fields({ names: [{ value: 'From Value', name: 'From Name', primary: true }] }))[0]?.name).toBe(
      'From Value',
    )
    expect(parse(fields({ names: [{ name: 'Only Name', primary: true }] }))[0]?.name).toBe('Only Name')
  })

  it('keeps every item of a Terra-shaped page', () => {
    const items = [1, 2, 3].map((i) =>
      wrapped({ id: `loc-${i}`, names: [{ language: 'en', value: `Sample ${i}`, primary: true }] }),
    )
    expect(parse(...items).map((p) => p.name)).toEqual(['Sample 1', 'Sample 2', 'Sample 3'])
  })
})

describe('excludeApproximate (regression)', () => {
  const place = (id: string, lngLat: [number, number]): NearbyPlace => ({
    locationId: id,
    name: `Sample ${id}`,
    category: 'food',
    rating: 4,
    numReviews: 10,
    lngLat,
  })
  const [cLng, cLat] = APPROXIMATE_CENTROID_LNGLAT

  it('holds the Phoenix centroid as [lng, lat]', () => {
    expect(APPROXIMATE_CENTROID_LNGLAT).toEqual([-112.07404, 33.44838])
  })

  it('drops places at the centroid to 4 decimals only', () => {
    const { kept, excluded } = excludeApproximate([
      place('exact', [cLng, cLat]),
      place('rounded', [-112.074041, 33.448379]),
      place('near', [-112.0745, 33.4484]),
      place('far', [-111.94, 33.42]),
    ])
    expect(kept.map((p) => p.locationId)).toEqual(['near', 'far'])
    expect(excluded).toBe(2)
  })

  it('drops every place at a pair shared by 3 or more, keeps pairs shared by 2', () => {
    const shared3: [number, number] = [-111.9, 33.5]
    const shared2: [number, number] = [-112.1, 33.6]
    const { kept, excluded } = excludeApproximate([
      place('a', shared3),
      place('b', shared3),
      place('c', shared3),
      place('d', shared2),
      place('e', shared2),
      place('f', [-112.2, 33.7]),
    ])
    expect(kept.map((p) => p.locationId)).toEqual(['d', 'e', 'f'])
    expect(excluded).toBe(3)
  })

  it('returns everything for an empty or all-distinct list', () => {
    expect(excludeApproximate([])).toEqual({ kept: [], excluded: 0 })
    const distinct = [place('x', [-112.2, 33.5]), place('y', [-112.3, 33.5])]
    expect(excludeApproximate(distinct)).toEqual({ kept: distinct, excluded: 0 })
  })
})

describe('parseReviewDates', () => {
  // Invented reviews in Terra's shape: publish_ts on each element, plus fields that must be ignored.
  const terraReview = (over: Record<string, unknown>) => ({
    id: 900001,
    rating: 4,
    trip_type: 'FAMILY',
    title: [{ language: 'en', value: 'Invented title', primary: true }],
    text: [{ language: 'en', value: 'Invented review text.', primary: true }],
    user: { username: 'sample_user' },
    photos: [],
    subratings: [],
    ...over,
  })

  it('reads publish_ts from Terra reviews, not travel_date (regression)', () => {
    const body = {
      data: [
        terraReview({ publish_ts: '2026-10-05T12:30:00.000Z', travel_date: '2026-09' }),
        terraReview({ publish_ts: '2026-07-21T08:00:00.000Z', travel_date: '2025-01' }),
      ],
      pagination: { page: 1, size: 2, total_pages: 3, total_elements: 6 },
    }
    expect(parseReviewDates(body)).toEqual(['2026-10-05T12:30:00.000Z', '2026-07-21T08:00:00.000Z'])
  })

  it('does not take travel_date as a publish date (regression)', () => {
    expect(REVIEW_DATE_FIELDS[0]).toBe('publish_ts')
    expect(REVIEW_DATE_FIELDS).not.toContain('travel_date')
    expect(parseReviewDates({ data: [terraReview({ travel_date: '2026-09' })] })).toBeNull()
  })

  it('treats the live empty shape (data [] plus pagination) as zero reviews (regression)', () => {
    const body = { data: [], pagination: { page: 1, size: 2, total_pages: 0, total_elements: 0 } }
    expect(parseReviewDates(body)).toEqual([])
    expect(dataItemCount(body)).toBe(0)
  })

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
  it('builds a bounding-box Nearby URL sorted by rating, 9 places', () => {
    const box = { swLat: 33.4, swLng: -112.1, neLat: 33.45, neLng: -112.05 }
    expect(buildNearbyBoxUrl(box, NEARBY_CATEGORY_RESTAURANTS)).toBe(
      `${TERRA_BASE_URL}/locations/nearby?sw_lat=33.400000&sw_lon=-112.100000&ne_lat=33.450000&ne_lon=-112.050000` +
        `&category=${NEARBY_CATEGORY_RESTAURANTS}&sort=rating,desc&size=9`,
    )
    expect(PLACES_PER_BOX).toBe(9)
  })

  it('caps the searched radius at the 3 mi live limit (under Terra\'s 5 mi radius limit)', () => {
    expect(TERRA_MAX_RADIUS_MI).toBe(5)
    expect(LIVE_MAX_RADIUS_MI).toBe(3)
    const cases: [number, number][] = [
      [2.5, 2.5],
      [3, 3],
      [3.01, 3],
      [5, 3],
      [60, 3],
    ]
    for (const [requested, sent] of cases) expect(liveRadiusMi(requested)).toBe(sent)
    // The grid for 60 mi is the grid for 3 mi.
    const at = { lat: 33.4484, lng: -112.074 }
    expect(nearbyBoxes({ ...at, radiusMi: 60 })).toEqual(nearbyBoxes({ ...at, radiusMi: 3 }))
  })

  it('searches a 2 x 1 grid of boxes, each under Terra\'s 50 km² limit', () => {
    expect([SEARCH_GRID_COLS, SEARCH_GRID_ROWS, TERRA_MAX_BOX_KM2]).toEqual([2, 1, 50])
    const boxes = nearbyBoxes({ lat: 33.4484, lng: -112.074, radiusMi: 3 })
    expect(boxes).toHaveLength(2)
    for (const b of boxes) {
      expect(b.swLat).toBeLessThan(b.neLat)
      expect(b.swLng).toBeLessThan(b.neLng)
      const area = boxAreaKm2(b)
      expect(area).toBeGreaterThan(40)
      expect(area).toBeLessThan(TERRA_MAX_BOX_KM2)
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
