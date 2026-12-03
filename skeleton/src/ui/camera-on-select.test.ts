import type { Map as MapLibreMap } from 'maplibre-gl';
import { describe, expect, it } from 'vitest';
import { createFakeMap } from '../testing/fake-map';
import { cameraPaddingForLayout } from '../map/camera';
import { findFeatureByItemId, moveCameraForListSelection } from './camera-on-select';

interface Item {
  key: string;
}

const polygon: GeoJSON.Feature = {
  type: 'Feature',
  properties: { key: 'a' },
  geometry: {
    type: 'Polygon',
    coordinates: [[[-112.1, 33.4], [-112.0, 33.4], [-112.0, 33.5], [-112.1, 33.5], [-112.1, 33.4]]],
  },
};
const point: GeoJSON.Feature = {
  type: 'Feature',
  properties: { key: 'b' },
  geometry: { type: 'Point', coordinates: [-111.9, 33.6] },
};
const results = [{ data: { features: [polygon] } }, { data: { features: [point] } }];
const toItem = (f: GeoJSON.Feature): Item => ({ key: String(f.properties?.['key']) });
const getItemId = (i: Item): string => i.key;

function setup() {
  const fake = createFakeMap();
  return { fake, map: fake as unknown as MapLibreMap };
}

describe('findFeatureByItemId', () => {
  it('finds a feature by the id the list uses, across results', () => {
    expect(findFeatureByItemId(results, 'a', toItem, getItemId)).toBe(polygon);
    expect(findFeatureByItemId(results, 'b', toItem, getItemId)).toBe(point);
  });

  it('returns null for an unknown id and survives a throwing toItem', () => {
    expect(findFeatureByItemId(results, 'zzz', toItem, getItemId)).toBeNull();
    const throwing = (): Item => {
      throw new Error('bad feature');
    };
    expect(findFeatureByItemId(results, 'a', throwing, getItemId)).toBeNull();
  });
});

describe('moveCameraForListSelection (Req 8.4, 8.6, 8.7)', () => {
  it('fits a polygon with cards padding and the 600 ms duration', () => {
    const { fake, map } = setup();
    const moved = moveCameraForListSelection({
      map, results, id: 'a', toItem, getItemId,
      layout: { mode: 'cards', sheetHeight: 'peek' }, reducedMotion: false,
    });
    expect(moved).toBe(true);
    expect(fake.cameraCalls).toHaveLength(1);
    const call = fake.cameraCalls[0]!;
    expect(call.method).toBe('fitBounds');
    expect(call.duration).toBe(600);
    expect(call.options['padding']).toEqual(cameraPaddingForLayout({ mode: 'cards', sheetHeight: 'peek' }));
  });

  it('eases to a point with sheet padding for the current sheet height', () => {
    const { fake, map } = setup();
    moveCameraForListSelection({
      map, results, id: 'b', toItem, getItemId,
      layout: { mode: 'sheet', sheetHeight: 'half' }, reducedMotion: false, viewportHeightPx: 800,
    });
    const call = fake.cameraCalls[0]!;
    expect(call.method).toBe('easeTo');
    expect(call.options['center']).toEqual([-111.9, 33.6]);
    expect(call.options['padding']).toEqual({ top: 0, right: 0, bottom: 400, left: 0 });
  });

  it('uses duration 0 under reduced motion', () => {
    const { fake, map } = setup();
    moveCameraForListSelection({
      map, results, id: 'a', toItem, getItemId,
      layout: { mode: 'cards', sheetHeight: 'peek' }, reducedMotion: true,
    });
    expect(fake.cameraCalls[0]?.duration).toBe(0);
  });

  it('does nothing without a map or a matching feature', () => {
    const { fake, map } = setup();
    const base = { results, toItem, getItemId, layout: { mode: 'cards', sheetHeight: 'peek' } as const, reducedMotion: false };
    expect(moveCameraForListSelection({ ...base, map: null, id: 'a' })).toBe(false);
    expect(moveCameraForListSelection({ ...base, map, id: 'missing' })).toBe(false);
    expect(fake.cameraCalls).toHaveLength(0);
  });
});
