import { describe, expect, it } from 'vitest'
import { TERRA_BASE_URL, buildNearbyBoxUrl, buildReviewsUrl } from './tripadvisor'
import { MAX_FIELD_ERRORS_CHARS, formatUpstreamFailure, upstreamPath } from './upstream-log'

// Invented key and messages only.
const KEY = 'invented-key-0b1c2d'

describe('upstreamPath', () => {
  it('drops the query string and masks the location id', () => {
    expect(upstreamPath(buildNearbyBoxUrl({ swLat: 33.4, swLng: -112.1, neLat: 33.45, neLng: -112 }, 'SAMPLE'))).toBe(
      '/api/locations/nearby',
    )
    expect(upstreamPath(buildReviewsUrl('123456'))).toBe('/api/locations/{id}/reviews')
    expect(upstreamPath(`${TERRA_BASE_URL}/locations/nearby-ish/reviews`)).toBe('/api/locations/{id}/reviews')
  })

  it('does not throw on a bad URL', () => {
    expect(upstreamPath('not a url')).toBe('(invalid url)')
  })
})

describe('formatUpstreamFailure', () => {
  it('writes path and status, plus field_errors when present', () => {
    const url = `${TERRA_BASE_URL}/locations/nearby?radius=30&unit=MI`
    expect(formatUpstreamFailure({ url, status: 500 }, [KEY])).toBe('places: upstream /api/locations/nearby -> 500')
    expect(formatUpstreamFailure({ url, status: 400, fieldErrors: 'sample\nlimit   message' }, [KEY])).toBe(
      'places: upstream /api/locations/nearby -> 400 field_errors="sample limit message"',
    )
  })

  it(`truncates field_errors to ${MAX_FIELD_ERRORS_CHARS} characters`, () => {
    const line = formatUpstreamFailure(
      { url: `${TERRA_BASE_URL}/locations/nearby`, status: 400, fieldErrors: 'y'.repeat(1000) },
      [KEY],
    )
    expect(line).toBe(`places: upstream /api/locations/nearby -> 400 field_errors="${'y'.repeat(200)}"`)
  })

  it('never contains the key, wherever it appears in the input', () => {
    const inputs = [
      { url: `${TERRA_BASE_URL}/locations/${KEY}/reviews?key=${KEY}`, status: 400, fieldErrors: `bad ${KEY}` },
      { url: `${TERRA_BASE_URL}/${KEY}/nearby`, status: 403 },
      { url: `${TERRA_BASE_URL}/locations/nearby`, status: 400, fieldErrors: `${'z'.repeat(190)}${KEY}` },
      { url: `${TERRA_BASE_URL}/locations/nearby`, status: 400, fieldErrors: `${KEY}${KEY} again ${KEY}` },
    ]
    for (const input of inputs) {
      const line = formatUpstreamFailure(input, [KEY, undefined, ''])
      expect(line).not.toContain(KEY)
      expect(line).not.toContain(KEY.slice(0, 12))
      expect(line).not.toContain('?')
    }
  })
})
