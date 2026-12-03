import type { Map as MapLibreMap } from 'maplibre-gl';
import { describe, expect, it } from 'vitest';
import { createFakeMap } from '../testing/fake-map';
import { contrastRatio } from '../ui/contrast';
import { lightTokens, nightMapTokens } from '../ui/tokens';
import { createLayerRegistry } from './registry';
import type { LayerDef } from './types';

// Feature: ui-polish, task 15.2 (generic `categorical` points option). **Validates: Requirements 17.2, 17.3, 17.4**

const def: LayerDef = {
  id: 'pts',
  source: 'src',
  type: 'points',
  property: 'kind',
  categorical: true,
  legend: { title: 'Kinds', format: (v) => (v === 0 ? 'Zero' : `Kind ${v}`) },
};

const data = (kinds: readonly unknown[]): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: kinds.map((kind, i) => ({
    type: 'Feature' as const,
    id: i + 1,
    properties: kind === undefined ? {} : { kind },
    geometry: { type: 'Point' as const, coordinates: [-112 + i * 0.01, 33.4] },
  })),
});

function mountWith(tokens = lightTokens, d: LayerDef = def) {
  const map = createFakeMap();
  map.setBaseLayers([{ id: 'place-labels', type: 'symbol' }]);
  const registry = createLayerRegistry(tokens);
  registry.register(d);
  registry.mount(map as unknown as MapLibreMap, 'src', data([0, 1]));
  return { map, registry };
}

describe('categorical points layer', () => {
  it.each([
    ['light', lightTokens],
    ['night', nightMapTokens],
  ])('colors by index from tokens.categorical in the %s Theme, with the noData fallback', (_name, tokens) => {
    const { map } = mountWith(tokens);
    const color = map.getLayer('pts')?.paint?.['circle-color'] as unknown[];
    expect(color.slice(0, 2)).toEqual(['match', ['get', 'kind']]);
    expect(color.slice(2)).toEqual([
      ...tokens.categorical.flatMap((c, i) => [i, c]),
      tokens.color.noData,
    ]);
    expect(color[3]).toBe(tokens.categorical[0]);
    expect(color[5]).toBe(tokens.categorical[1]);
  });

  it.each([
    ['light', lightTokens],
    ['night', nightMapTokens],
  ])('outlines points at least 1 px wide and 3:1 against bg in the %s Theme', (_name, tokens) => {
    const paint = mountWith(tokens).map.getLayer('pts')?.paint ?? {};
    expect(paint['circle-stroke-width'] as number).toBeGreaterThanOrEqual(1);
    expect(contrastRatio(paint['circle-stroke-color'] as string, tokens.color.bg)).toBeGreaterThanOrEqual(3);
  });

  it('keeps the default surface outline and sequential palette when `categorical` is off', () => {
    const { map } = mountWith(lightTokens, { ...def, categorical: undefined, palette: 'viridis' });
    expect(map.getLayer('pts')?.paint?.['circle-stroke-color']).toBe(lightTokens.color.surface);
    expect(map.getLayer('pts')?.paint?.['circle-stroke-width']).toBe(1);
  });

  it('lists one legend class per index present, in the palette color, plus No data for other values', () => {
    const { registry } = mountWith();
    const legend = registry.legend('pts', data([1, 0, 1, 0]));
    expect(legend.classes.map((c) => [c.label, c.color])).toEqual([
      ['Zero', lightTokens.categorical[0]],
      ['Kind 1', lightTokens.categorical[1]],
    ]);

    const withGaps = registry.legend('pts', data([1, 9, 0.5, undefined]));
    expect(withGaps.classes.map((c) => c.label)).toEqual(['Kind 1', 'No data']);
    expect(withGaps.classes[1]?.color).toBe(lightTokens.color.noData);
  });
});
