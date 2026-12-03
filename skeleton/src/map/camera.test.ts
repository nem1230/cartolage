import type { Map as MapLibreMap } from 'maplibre-gl';
import { describe, expect, it } from 'vitest';
import { createFakeMap } from '../testing/fake-map';
import { cameraPaddingForLayout, moveCameraToFeature } from './camera';
import type { CameraPadding } from './camera';

const PADDING: CameraPadding = { top: 0, right: 0, bottom: 32, left: 432 };

function setup() {
  const fake = createFakeMap();
  return { fake, map: fake as unknown as MapLibreMap };
}

const polygon: GeoJSON.Feature = {
  type: 'Feature',
  properties: {},
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [-112.1, 33.4],
        [-112.0, 33.4],
        [-112.0, 33.5],
        [-112.1, 33.5],
        [-112.1, 33.4],
      ],
    ],
  },
};

describe('cameraPaddingForLayout', () => {
  it('pads the left by the Card stack in the cards layout', () => {
    const p = cameraPaddingForLayout({ mode: 'cards', sheetHeight: 'full' }, 900);
    expect(p.left).toBe(432);
    expect(p.top).toBe(0);
    expect(p.right).toBe(0);
  });

  it('pads the bottom by the sheet height in the sheet layout', () => {
    const at = (sheetHeight: 'peek' | 'half' | 'full') =>
      cameraPaddingForLayout({ mode: 'sheet', sheetHeight }, 800);
    expect(at('peek')).toEqual({ top: 0, right: 0, bottom: 80, left: 0 });
    expect(at('half').bottom).toBe(400);
    expect(at('full').bottom).toBeGreaterThan(at('half').bottom);
    expect(at('full').bottom).toBeLessThan(800);
  });

  it('falls back to a default viewport height for bad input', () => {
    const p = cameraPaddingForLayout({ mode: 'sheet', sheetHeight: 'half' }, Number.NaN);
    expect(p.bottom).toBeGreaterThan(0);
  });

  it('never returns negative padding for a viewport shorter than the edge clearance', () => {
    const p = cameraPaddingForLayout({ mode: 'sheet', sheetHeight: 'full' }, 1);
    expect(p.bottom).toBeGreaterThanOrEqual(0);
    expect(p).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
  });
});

describe('moveCameraToFeature', () => {
  it('fits polygon bounds with padding and a 1-1000 ms duration', () => {
    const { fake, map } = setup();
    moveCameraToFeature(map, polygon, { padding: PADDING, reducedMotion: false });
    expect(fake.cameraCalls).toHaveLength(1);
    const call = fake.cameraCalls[0]!;
    expect(call.method).toBe('fitBounds');
    expect(call.target).toEqual([
      [-112.1, 33.4],
      [-112.0, 33.5],
    ]);
    expect(call.options['padding']).toEqual(PADDING);
    expect(call.duration).toBeGreaterThanOrEqual(1);
    expect(call.duration).toBeLessThanOrEqual(1000);
  });

  it('fits a line feature', () => {
    const { fake, map } = setup();
    const line: GeoJSON.Feature = {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates: [
          [-112.0, 33.4],
          [-111.9, 33.6],
        ],
      },
    };
    moveCameraToFeature(map, line, { padding: PADDING, reducedMotion: false });
    expect(fake.cameraCalls[0]?.method).toBe('fitBounds');
  });

  it('eases to a point in [lng, lat] order with padding', () => {
    const { fake, map } = setup();
    const point: GeoJSON.Feature = {
      type: 'Feature',
      properties: {},
      geometry: { type: 'Point', coordinates: [-112.074, 33.4484] },
    };
    moveCameraToFeature(map, point, { padding: PADDING, reducedMotion: false });
    const call = fake.cameraCalls[0]!;
    expect(call.method).toBe('easeTo');
    expect(call.options['center']).toEqual([-112.074, 33.4484]);
    expect(call.options['padding']).toEqual(PADDING);
    expect(call.duration).toBeGreaterThanOrEqual(1);
  });

  it('uses duration 0 under reduced motion for polygons and points', () => {
    const { fake, map } = setup();
    const point: GeoJSON.Feature = {
      type: 'Feature',
      properties: {},
      geometry: { type: 'Point', coordinates: [-112, 33] },
    };
    moveCameraToFeature(map, polygon, { padding: PADDING, reducedMotion: true });
    moveCameraToFeature(map, point, { padding: PADDING, reducedMotion: true });
    expect(fake.cameraCalls.map((c) => c.duration)).toEqual([0, 0]);
  });

  it('does nothing for empty, missing, or invalid geometry and never throws', () => {
    const { fake, map } = setup();
    const bad: unknown[] = [
      { type: 'Feature', properties: {}, geometry: null },
      { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [] } },
      { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [] } },
      { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [Number.NaN, 5] } },
      { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [33.4, 200] } },
      { type: 'Feature', properties: {}, geometry: { type: 'GeometryCollection', geometries: [] } },
      {},
      null,
      undefined,
    ];
    for (const feature of bad) {
      expect(() =>
        moveCameraToFeature(map, feature as GeoJSON.Feature, { padding: PADDING, reducedMotion: false }),
      ).not.toThrow();
    }
    expect(fake.cameraCalls).toHaveLength(0);
  });

  it('ignores invalid vertices but fits the valid ones', () => {
    const { fake, map } = setup();
    const feature: GeoJSON.Feature = {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates: [
          [-112, 33],
          [Number.NaN, 0],
          [-111, 34],
        ],
      },
    };
    moveCameraToFeature(map, feature, { padding: PADDING, reducedMotion: false });
    expect(fake.cameraCalls[0]?.target).toEqual([
      [-112, 33],
      [-111, 34],
    ]);
  });

  it('does not throw on antimeridian or polar geometry', () => {
    const { fake, map } = setup();
    const wide: GeoJSON.Feature = {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates: [
          [179.9, 89.9],
          [-179.9, -89.9],
        ],
      },
    };
    expect(() => moveCameraToFeature(map, wide, { padding: PADDING, reducedMotion: false })).not.toThrow();
    expect(fake.cameraCalls).toHaveLength(1);
  });

  it('swallows errors from the map', () => {
    const map = {
      fitBounds() {
        throw new Error('boom');
      },
    } as unknown as MapLibreMap;
    expect(() => moveCameraToFeature(map, polygon, { padding: PADDING, reducedMotion: false })).not.toThrow();
  });
});
