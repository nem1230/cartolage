import type { Map as MapLibreMap } from 'maplibre-gl';
import { describe, expect, it, vi } from 'vitest';
import { lightTokens } from '../ui/tokens';
import { buildLegend, NO_DATA_LABEL } from './legend';
import { createLayerRegistry } from './registry';
import type { LayerDef } from './types';

const data: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', geometry: { type: 'Point', coordinates: [-112.07, 33.44] }, properties: { v: 1 } },
    { type: 'Feature', geometry: { type: 'Point', coordinates: [-112.08, 33.45] }, properties: { v: 9 } },
    { type: 'Feature', geometry: { type: 'Point', coordinates: [-112.09, 33.46] }, properties: {} },
  ],
};

const choropleth: LayerDef = {
  id: 'area-fill',
  source: 'src',
  type: 'choropleth',
  property: 'v',
  legend: { title: 'Value', classes: 3 },
};
const points: LayerDef = { id: 'dots', source: 'src', type: 'points', property: 'v', legend: { title: 'Dots' } };

function stubMap() {
  const stub = {
    getSource: vi.fn(() => undefined),
    addSource: vi.fn(),
    getLayer: vi.fn(() => undefined),
    addLayer: vi.fn(),
    setLayoutProperty: vi.fn(),
  };
  return { stub, map: stub as unknown as MapLibreMap };
}

describe('legend', () => {
  it('shows "No data" when a value is missing', () => {
    const legend = buildLegend(choropleth, [1, 5, null], lightTokens.palettes.viridis);
    const last = legend.classes[legend.classes.length - 1];
    expect(last?.label).toBe(NO_DATA_LABEL);
    expect(last?.noData).toBe(true);
  });

  it('omits "No data" when all values are present', () => {
    const legend = buildLegend(choropleth, [1, 5], lightTokens.palettes.viridis);
    expect(legend.classes.some((c) => c.noData)).toBe(false);
  });
});

describe('layer registry mount', () => {
  it('adds a source and a fill layer for a choropleth', () => {
    const registry = createLayerRegistry(lightTokens);
    registry.register(choropleth);
    const { stub, map } = stubMap();
    registry.mount(map, 'src', data);
    expect(stub.addSource).toHaveBeenCalledWith('src', { type: 'geojson', data });
    expect(stub.addLayer).toHaveBeenCalledTimes(1);
    expect(stub.addLayer.mock.calls[0]?.[0]).toMatchObject({ id: 'area-fill', type: 'fill', source: 'src' });
  });

  it('adds a circle layer for points', () => {
    const registry = createLayerRegistry(lightTokens);
    registry.register(points);
    const { stub, map } = stubMap();
    registry.mount(map, 'src', data);
    expect(stub.addSource).toHaveBeenCalledTimes(1);
    expect(stub.addLayer.mock.calls[0]?.[0]).toMatchObject({ id: 'dots', type: 'circle', source: 'src' });
  });

  it('sets layout visibility through setVisible', () => {
    const registry = createLayerRegistry(lightTokens);
    const { stub, map } = stubMap();
    registry.setVisible(map, 'dots', false);
    expect(stub.setLayoutProperty).toHaveBeenLastCalledWith('dots', 'visibility', 'none');
    registry.setVisible(map, 'dots', true);
    expect(stub.setLayoutProperty).toHaveBeenLastCalledWith('dots', 'visibility', 'visible');
  });
});
