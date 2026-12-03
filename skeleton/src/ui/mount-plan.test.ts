import { describe, expect, it } from 'vitest';
import type { LoadResult } from '../adapters/index';
import type { AreaQuery } from '../area/index';
import {
  createLayersRig,
  LAYERS_SOURCE_ID,
  layersFixtureData,
  newSelectionOutline,
} from '../testing/light-mode-layers';
import { drawAreaOutline, mountAllLayers, OUTLINE_ID } from './mount-plan';

// Feature: light-mode-layers-invisible. **Validates: Requirements 2.1, 2.2, 3.2, 3.3, 3.4**

const results = [{ adapterId: LAYERS_SOURCE_ID, data: layersFixtureData }] as unknown as readonly LoadResult<
  Record<string, unknown>
>[];
const specs = [
  { id: 'alpha', visibleByDefault: undefined },
  { id: 'beta', visibleByDefault: undefined },
];

describe('mountAllLayers', () => {
  it('mounts sources and layers, applies the active layer, mounts outlines and re-applies the selection', () => {
    const rig = createLayersRig(specs);
    mountAllLayers(rig.asMap, {
      results,
      layerRegistry: rig.registry,
      selectionOutline: newSelectionOutline(),
      activeLayerId: 'beta',
      selectedId: '2',
    });
    const { map } = rig;
    expect(map.getSource(LAYERS_SOURCE_ID)).toBeDefined();
    expect(map.layerIds()).toEqual(expect.arrayContaining(['alpha', 'beta']));
    // Active layer applied: only beta is visible.
    expect(map.getLayoutProperty('alpha', 'visibility')).toBe('none');
    expect(map.getLayoutProperty('beta', 'visibility')).not.toBe('none');
    // Outlines mounted on top of the data layers.
    const outlineIds = map.layerIds().filter((id) => id.startsWith('cl-selected-'));
    expect(outlineIds.length).toBeGreaterThan(0);
    const lastData = Math.max(...['alpha', 'beta'].map((id) => map.layerIds().indexOf(id)));
    for (const id of outlineIds) expect(map.layerIds().indexOf(id)).toBeGreaterThan(lastData);
    // Selection re-applied.
    expect(map.getFeatureState({ source: LAYERS_SOURCE_ID, id: 2 })['selected']).toBe(true);
  });

  it('falls back to the resolved default layer when none is active, and is idempotent', () => {
    const rig = createLayersRig(specs);
    const deps = {
      results,
      layerRegistry: rig.registry,
      selectionOutline: newSelectionOutline(),
      activeLayerId: null,
      selectedId: null,
    };
    mountAllLayers(rig.asMap, deps);
    mountAllLayers(rig.asMap, deps);
    expect(rig.addSourceCalls.get(LAYERS_SOURCE_ID)).toBe(1);
    expect(rig.addLayerCalls.get('alpha')).toBe(1);
    expect(rig.addLayerCalls.get('beta')).toBe(1);
    expect(rig.map.getLayoutProperty('alpha', 'visibility')).not.toBe('none');
    expect(rig.map.getLayoutProperty('beta', 'visibility')).toBe('none');
  });
});

describe('drawAreaOutline', () => {
  const radius = (lng: number): AreaQuery => ({ kind: 'radius', center: [lng, 10], radius: 5, unit: 'km' });
  const outlineData = (rig: ReturnType<typeof createLayersRig>): GeoJSON.FeatureCollection =>
    (rig.map.getSource(OUTLINE_ID) as unknown as { data: GeoJSON.FeatureCollection }).data;

  it('adds the source and layer once, then updates through setData', () => {
    const rig = createLayersRig(specs);
    drawAreaOutline(rig.asMap, radius(0), '#ff0000');
    const first = outlineData(rig);
    expect(first.features).toHaveLength(1);
    drawAreaOutline(rig.asMap, radius(20), '#ff0000');
    expect(rig.addSourceCalls.get(OUTLINE_ID)).toBe(1);
    expect(rig.addLayerCalls.get(OUTLINE_ID)).toBe(1);
    expect(rig.setDataCalls.get(OUTLINE_ID)).toBe(1);
    expect(outlineData(rig)).not.toEqual(first);
    expect(outlineData(rig).features).toHaveLength(1);
  });

  it('clears the data for a non-radius area', () => {
    const rig = createLayersRig(specs);
    drawAreaOutline(rig.asMap, radius(0), '#ff0000');
    drawAreaOutline(rig.asMap, { kind: 'bbox', bbox: [0, 0, 1, 1] }, '#ff0000');
    expect(outlineData(rig).features).toEqual([]);
    expect(rig.addSourceCalls.get(OUTLINE_ID)).toBe(1);
  });

  it('adds an empty source for a non-radius area on first draw', () => {
    const rig = createLayersRig(specs);
    drawAreaOutline(rig.asMap, { kind: 'bbox', bbox: [0, 0, 1, 1] }, '#ff0000');
    expect(outlineData(rig).features).toEqual([]);
    expect(rig.map.getLayer(OUTLINE_ID)).toBeDefined();
  });
});
