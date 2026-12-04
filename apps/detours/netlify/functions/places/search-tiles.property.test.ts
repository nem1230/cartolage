import distance from '@turf/distance'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { boxAreaKm2, coveringTiles, type Box } from './search-tiles'

// Invariants of the box grid used for the Nearby search: every box stays under the 50 km² cap,
// and together the boxes cover the whole search circle.

const MAX_BOX_KM2 = 50
const KM_PER_MI = 1.609344
const inBox = (b: Box, lat: number, lng: number): boolean =>
  lat >= b.swLat && lat <= b.neLat && lng >= b.swLng && lng <= b.neLng

// [cols, rows, largest radius in mi]: the live plan (2 x 1 up to 3 mi) and a 2 x 3 grid up to 5 mi.
describe.each([
  [2, 1, 3],
  [2, 3, 5],
])('coveringTiles (%i x %i grid, radius up to %i mi)', (cols, rows, maxRadiusMi) => {
  const centerArb = fc.record({
    lat: fc.double({ min: -60, max: 60, noNaN: true }),
    lng: fc.double({ min: -170, max: 170, noNaN: true }),
  })
  const radiusMiArb = fc.double({ min: 0.5, max: maxRadiusMi, noNaN: true })

  it('keeps every box under 50 km²', () => {
    fc.assert(
      fc.property(centerArb, radiusMiArb, (center, radiusMi) => {
        const boxes = coveringTiles(center, radiusMi * KM_PER_MI, cols, rows)
        expect(boxes).toHaveLength(cols * rows)
        for (const b of boxes) {
          expect(b.swLat).toBeLessThan(b.neLat)
          expect(b.swLng).toBeLessThan(b.neLng)
          expect(boxAreaKm2(b)).toBeLessThan(MAX_BOX_KM2)
        }
      }),
      { numRuns: 300 },
    )
  })

  it('covers every point of the circle', () => {
    fc.assert(
      fc.property(
        centerArb,
        radiusMiArb,
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 360, noNaN: true }),
        (center, radiusMi, fraction, bearingDeg) => {
          // A point at `fraction` of the radius along `bearingDeg`, by spherical destination.
          const R = 6371.0088
          const d = (radiusMi * KM_PER_MI * fraction) / R
          const th = (bearingDeg * Math.PI) / 180
          const p1 = (center.lat * Math.PI) / 180
          const l1 = (center.lng * Math.PI) / 180
          const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(th))
          const l2 =
            l1 + Math.atan2(Math.sin(th) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2))
          const lat = (p2 * 180) / Math.PI
          const lng = (l2 * 180) / Math.PI
          // Guard the construction itself: the point really is inside the circle.
          expect(distance([center.lng, center.lat], [lng, lat], { units: 'miles' })).toBeLessThanOrEqual(
            radiusMi + 1e-6,
          )
          const boxes = coveringTiles(center, radiusMi * KM_PER_MI, cols, rows)
          expect(boxes.some((b) => inBox(b, lat, lng))).toBe(true)
        },
      ),
      { numRuns: 500 },
    )
  })
})
