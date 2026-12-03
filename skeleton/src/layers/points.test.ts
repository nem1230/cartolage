import type { Map as MapLibreMap } from 'maplibre-gl';
import { describe, expect, it } from 'vitest';
import { createFakeMap } from '../testing/fake-map';
import type { FakeMap } from '../testing/fake-map';
import { contrastRatio } from '../ui/contrast';
import { lightTokens } from '../ui/tokens';
import { attachMapInteraction } from '../map/interaction';
import type { InteractionMap } from '../map/interaction';
import { firstLabelLayerId } from '../map/label-order';
import { ornamentImageId } from '../map/raster';
import {
  clusterCountLayerId,
  clusterLayerId,
  clusterOptionIssues,
  iconImageId,
  iconLayerId,
  labelLayerId,
} from './points';
import { createLayerRegistry } from './registry';
import type { LayerDef } from './types';

const asMap = (map: FakeMap): MapLibreMap => map as unknown as MapLibreMap;

const points = (n: number): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: Array.from({ length: n }, (_, i) => ({
    type: 'Feature' as const,
    id: i + 1,
    properties: { kind: i % 2 === 0 ? 'a' : 'b', name: `P${i + 1}` },
    geometry: { type: 'Point' as const, coordinates: [-112 + i * 0.01, 33.4] },
  })),
});

const baseDef: LayerDef = { id: 'pts', source: 'src', type: 'points', legend: { title: 'Points' } };
const svg = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/></svg>';

function newMap(): FakeMap {
  const map = createFakeMap();
  map.setBaseLayers([
    { id: 'bg', type: 'background' },
    { id: 'place-labels', type: 'symbol' },
  ]);
  return map;
}

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('points layer without icon, label or cluster', () => {
  it('draws the same circle layer on a plain source', () => {
    const map = newMap();
    const registry = createLayerRegistry(lightTokens);
    registry.register(baseDef);
    registry.mount(asMap(map), 'src', points(3));

    expect(map.getSource('src')).toEqual({ type: 'geojson', data: points(3) });
    expect(map.layerIds()).toEqual(['bg', 'place-labels', 'pts']);
    const layer = map.getLayer('pts');
    expect(layer?.type).toBe('circle');
    expect(layer).not.toHaveProperty('filter');
    expect(registry.interactiveLayerIds()).toEqual(['pts']);
  });
});

describe('cluster option', () => {
  const def: LayerDef = { ...baseDef, cluster: { maxZoom: 9, radiusPx: 50 } };

  it('adds the source with cluster options and draws marker and count layers above the basemap labels', () => {
    const map = newMap();
    const registry = createLayerRegistry(lightTokens);
    registry.register(def);
    registry.mount(asMap(map), 'src', points(4));

    expect(map.getSource('src')).toMatchObject({ cluster: true, clusterMaxZoom: 9, clusterRadius: 50 });
    expect(map.layerIds()).toEqual([
      'bg',
      'place-labels',
      'pts',
      clusterLayerId('pts'),
      clusterCountLayerId('pts'),
    ]);
    expect(map.getLayer('pts')?.filter).toEqual(['!', ['has', 'point_count']]);
    expect(map.getLayer(clusterLayerId('pts'))?.type).toBe('circle');
    expect(registry.interactiveLayerIds()).toEqual(['pts', clusterLayerId('pts')]);
  });

  it('keeps cluster count text at 4.5:1 or better against the marker fill', () => {
    const map = newMap();
    const registry = createLayerRegistry(lightTokens);
    registry.register(def);
    registry.mount(asMap(map), 'src', points(4));
    const text = map.getLayer(clusterCountLayerId('pts'))?.paint?.['text-color'] as string;
    expect(contrastRatio(text, lightTokens.color.accent)).toBeGreaterThanOrEqual(4.5);
  });

  it('uses the marker ornament once its image exists, keeping the count on top', () => {
    const map = newMap();
    const registry = createLayerRegistry(lightTokens);
    registry.register(def);
    registry.mount(asMap(map), 'src', points(4));
    map.addImage(ornamentImageId('light', 'clusterMarker'), {});
    map.fire('idle');

    expect(map.getLayer(clusterLayerId('pts'))?.type).toBe('symbol');
    const order = map.layerIds();
    expect(order.indexOf(clusterCountLayerId('pts'))).toBeGreaterThan(order.indexOf(clusterLayerId('pts')));
    expect(order.indexOf(clusterLayerId('pts'))).toBeGreaterThan(order.indexOf('place-labels'));
    const text = map.getLayer(clusterCountLayerId('pts'))?.paint?.['text-color'] as string;
    expect(contrastRatio(text, lightTokens.color.text)).toBeGreaterThanOrEqual(4.5);
  });

  it('does not cluster a source that holds non-point features', () => {
    const map = newMap();
    const registry = createLayerRegistry(lightTokens);
    registry.register(def);
    const mixed = points(1);
    mixed.features.push({
      type: 'Feature',
      id: 9,
      properties: {},
      geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] },
    });
    registry.mount(asMap(map), 'src', mixed);
    expect(map.getSource('src')).toEqual({ type: 'geojson', data: mixed });
    expect(map.getLayer(clusterLayerId('pts'))).toBeUndefined();
  });

  it('filters clusters out of a non-clustered layer that shares the source', () => {
    const map = newMap();
    const registry = createLayerRegistry(lightTokens);
    registry.register(def);
    registry.register({ ...baseDef, id: 'plain' });
    registry.mount(asMap(map), 'src', points(4));
    expect(map.getLayer('plain')?.filter).toEqual(['!', ['has', 'point_count']]);
  });

  it('shows and hides the cluster layers with the base layer', () => {
    const map = newMap();
    const registry = createLayerRegistry(lightTokens);
    registry.register(def);
    registry.mount(asMap(map), 'src', points(4));
    registry.setVisible(asMap(map), 'pts', false);
    for (const id of ['pts', clusterLayerId('pts'), clusterCountLayerId('pts')]) {
      expect(map.getLayoutProperty(id, 'visibility')).toBe('none');
    }
  });

  it('rejects out-of-range settings naming the layer and the setting', () => {
    const registry = createLayerRegistry(lightTokens);
    expect(() => registry.register({ ...baseDef, id: 'x', cluster: { maxZoom: 25, radiusPx: 50 } })).toThrow(
      /"x".*cluster\.maxZoom/,
    );
    expect(() => registry.register({ ...baseDef, id: 'y', cluster: { maxZoom: 5, radiusPx: 0 } })).toThrow(
      /"y".*cluster\.radiusPx/,
    );
    expect(clusterOptionIssues('z', { maxZoom: 0, radiusPx: 200 })).toEqual([]);
    expect(clusterOptionIssues('z', { maxZoom: 24, radiusPx: 1 })).toEqual([]);
    expect(clusterOptionIssues('z', { maxZoom: Number.NaN, radiusPx: 201 })).toHaveLength(2);
  });

  it('leaves the selection alone when a cluster is clicked', () => {
    const map = newMap();
    const registry = createLayerRegistry(lightTokens);
    registry.register(def);
    registry.mount(asMap(map), 'src', points(4));
    map.setRenderedFeatures([
      { layerId: clusterLayerId('pts'), properties: { cluster: true, cluster_id: 1, point_count: 3 } },
    ]);
    const calls: string[] = [];
    attachMapInteraction(map as unknown as InteractionMap, () => ({
      interactiveLayerIds: registry.interactiveLayerIds(),
      onSelect: () => calls.push('select'),
      onClear: () => calls.push('clear'),
    }));
    map.fire('click', { point: { x: 1, y: 1 } });
    expect(calls).toEqual([]);

    map.setRenderedFeatures([{ layerId: 'pts', id: 2, properties: {} }]);
    map.fire('click', { point: { x: 1, y: 1 } });
    expect(calls).toEqual(['select']);
  });
});

describe('label option', () => {
  it('adds a text layer that draws nothing for a missing or empty value', () => {
    const map = newMap();
    const registry = createLayerRegistry(lightTokens);
    registry.register({ ...baseDef, label: { property: 'name' } });
    registry.mount(asMap(map), 'src', points(2));

    const label = map.getLayer(labelLayerId('pts'));
    expect(label?.type).toBe('symbol');
    expect(label?.layout?.['text-field']).toEqual(['to-string', ['coalesce', ['get', 'name'], '']]);
    expect(map.getLayer('pts')?.type).toBe('circle');
    // The data label layer is not a basemap label: `firstLabelLayerId` still finds the basemap one.
    expect(firstLabelLayerId(asMap(map))).toBe('place-labels');
    expect(registry.interactiveLayerIds()).toEqual(['pts']);
  });
});

describe('icon option', () => {
  const def: LayerDef = { ...baseDef, icon: { property: 'kind', images: { a: { svg }, b: { svg } } } };

  it('adds the symbol layer for mapped values once their images are registered', async () => {
    const map = newMap();
    // Images already on the map are reused, so no canvas is needed.
    map.addImage(iconImageId('pts', 'a'), {});
    const registry = createLayerRegistry(lightTokens);
    registry.register(def);
    registry.mount(asMap(map), 'src', points(2));
    await settle();

    const icons = map.getLayer(iconLayerId('pts'));
    expect(icons?.type).toBe('symbol');
    expect(icons?.layout?.['icon-image']).toEqual([
      'match',
      ['to-string', ['coalesce', ['get', 'kind'], '']],
      'a',
      iconImageId('pts', 'a'),
      '',
    ]);
    // Mapped features hide their circle; unmapped ones keep it.
    expect(map.getLayer('pts')?.paint?.['circle-opacity']).toEqual([
      'match',
      ['to-string', ['coalesce', ['get', 'kind'], '']],
      ['a'],
      0,
      1,
    ]);
    expect(map.layerIds().indexOf(iconLayerId('pts'))).toBeGreaterThan(map.layerIds().indexOf('place-labels'));
    expect(registry.interactiveLayerIds()).toEqual(['pts']);
  });

  it('keeps the plain circle layer when no image can be registered', async () => {
    const map = newMap();
    const registry = createLayerRegistry(lightTokens);
    registry.register(def);
    registry.mount(asMap(map), 'src', points(2));
    await settle();

    expect(map.getLayer(iconLayerId('pts'))).toBeUndefined();
    expect(map.getLayer('pts')?.paint?.['circle-opacity']).toBeUndefined();
  });
});
