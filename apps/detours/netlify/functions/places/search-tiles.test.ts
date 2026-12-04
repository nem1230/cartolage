import { describe, expect, it } from 'vitest'
import { boxAreaKm2, coveringTiles } from './search-tiles'

describe('coveringTiles', () => {
  const PHOENIX = { lat: 33.4484, lng: -112.074 }

  it('orders boxes row by row from the south-west and shares edges', () => {
    const [b0, b1, b2] = coveringTiles(PHOENIX, 8, 2, 3)
    expect(b0!.swLat).toBe(b1!.swLat)
    expect(b0!.neLng).toBe(b1!.swLng)
    expect(b2!.swLat).toBe(b0!.neLat)
    expect(b2!.swLng).toBe(b0!.swLng)
  })

  it('spans the radius (plus a 1% margin) each way from the center', () => {
    const boxes = coveringTiles(PHOENIX, 8.04672, 2, 3)
    const south = Math.min(...boxes.map((b) => b.swLat))
    const north = Math.max(...boxes.map((b) => b.neLat))
    expect((north - south) / 2).toBeCloseTo((8.04672 * 1.01) / 111.195, 4)
    expect((south + north) / 2).toBeCloseTo(PHOENIX.lat, 9)
  })

  it('gives about 44 km² per box for 5 mi in 2 x 3, and about 47.5 km² for 3 mi in 2 x 1', () => {
    for (const b of coveringTiles(PHOENIX, 8.04672, 2, 3)) expect(boxAreaKm2(b)).toBeCloseTo(44, 0)
    for (const b of coveringTiles(PHOENIX, 4.828032, 2, 1)) expect(Math.abs(boxAreaKm2(b) - 47.5)).toBeLessThan(0.5)
  })

  it('stays finite and in range near a pole or the antimeridian (out of scope, must not crash)', () => {
    for (const center of [
      { lat: 89.99, lng: 0 },
      { lat: -90, lng: 10 },
      { lat: 10, lng: 179.99 },
      { lat: 0, lng: -180 },
    ]) {
      for (const b of coveringTiles(center, 8, 2, 3)) {
        for (const v of [b.swLat, b.neLat]) expect(v >= -90 && v <= 90).toBe(true)
        for (const v of [b.swLng, b.neLng]) expect(v >= -180 && v <= 180).toBe(true)
        expect(Number.isFinite(boxAreaKm2(b))).toBe(true)
      }
    }
  })
})
