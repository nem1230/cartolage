import type { Map as MapLibreMap } from 'maplibre-gl';
import { describe, expect, it, vi } from 'vitest';
import { applyActiveLayer, resolveActiveLayerId } from '../layers/active-layer';
import { computeBreaks, scoreToLegendClass } from '../layers/legend';
import { createLayerRegistry } from '../layers/registry';
import { createSelectionOutline } from '../layers/selection';
import type { LayerDef } from '../layers/types';
import { createFakeMap } from '../testing/fake-map';
import type { FakeMap } from '../testing/fake-map';
import { lightTokens } from '../ui/tokens';
import { drawAreaOutline, mountAllLayers, OUTLINE_ID } from '../ui/mount-plan';
import type { LoadResult } from '../adapters/index';
import type { AreaQuery } from '../area/index';
import { createMountScheduler, isStyleNotReadyError } from './mount-scheduler';
import type { MountSchedulerMap } from './mount-scheduler';
import { createLayersRig, LAYERS_SOURCE_ID, layersFixtureData, newSelectionOutline } from '../testing/light-mode-layers';
import { attachMapInteraction } from './interaction';

// Real registry + fake map + selection outline + interaction, wired the way AppShell wires them.
// Validates: Requirements 2.3, 2.7, 3.2, 3.3, 3.4, 3.5, 3.9

const SOURCE = 'areas';

function square(x: number, y: number): GeoJSON.Polygon {
  return {
    type: 'Polygon',
    coordinates: [
      [
        [x, y],
        [x + 1, y],
        [x + 1, y + 1],
        [x, y + 1],
        [x, y],
      ],
    ],
  };
}

const data: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', id: 17, properties: { income: 10 }, geometry: square(0, 0) },
    { type: 'Feature', id: 18, properties: { income: 20 }, geometry: square(2, 0) },
    { type: 'Feature', id: 19, properties: { income: 30 }, geometry: { type: 'Point', coordinates: [4.5, 0.5] } },
  ],
};

const scoredDef: LayerDef = {
  id: 'scored',
  source: SOURCE,
  type: 'runtime-value',
  range: { min: 0, max: 100 },
  legend: { title: 'Score' },
};

const incomeDef: LayerDef = {
  id: 'income',
  source: SOURCE,
  type: 'choropleth',
  property: 'income',
  legend: { title: 'Income' },
};

const asMap = (m: FakeMap): MapLibreMap => m as unknown as MapLibreMap;
const at = { point: { x: 5, y: 5 } };

/** Wires the pieces and mimics the shell: a stored selection plus AppShell's mountAll. */
function wire(options: { defs?: readonly LayerDef[]; data?: GeoJSON.FeatureCollection } = {}) {
  const defs = options.defs ?? [scoredDef, incomeDef];
  const mounted = options.data ?? data;
  const map = createFakeMap();
  const registry = createLayerRegistry(lightTokens);
  for (const def of defs) registry.register(def);
  const outline = createSelectionOutline(lightTokens);

  const stored: { selectedId: string | null; activeLayerId: string | null } = {
    selectedId: null,
    activeLayerId: 'scored',
  };
  const onSelect = vi.fn((id: string | number) => {
    stored.selectedId = String(id);
    outline.select(asMap(map), stored.selectedId);
  });
  const onClear = vi.fn(() => {
    stored.selectedId = null;
    outline.select(asMap(map), null);
  });
  const onHover = vi.fn();

  const mountAll = (): void => {
    registry.mount(asMap(map), SOURCE, mounted);
    applyActiveLayer(asMap(map), registry, resolveActiveLayerId(registry.list(), stored.activeLayerId));
    outline.mount(asMap(map), SOURCE, mounted);
    outline.select(asMap(map), stored.selectedId);
  };
  const switchLayer = (id: string): void => {
    stored.activeLayerId = id;
    applyActiveLayer(asMap(map), registry, id);
  };
  const attach = (): (() => void) =>
    attachMapInteraction(map, () => ({
      interactiveLayerIds: registry.interactiveLayerIds(),
      onSelect,
      onClear,
      onHover,
    }));
  const selectedKeys = (): string[] =>
    Object.entries(map.featureStates())
      .filter(([, state]) => state['selected'] === true)
      .map(([key]) => key)
      .sort();

  return { map, registry, outline, stored, onSelect, onClear, onHover, mountAll, switchLayer, attach, selectedKeys };
}

describe('interaction, registry and outline together', () => {
  it('survives click, hover, layer switch, runtime values, style reset and re-mount with a correct final table', () => {
    const w = wire();
    const { map, registry } = w;
    w.mountAll();
    w.attach();
    expect(map.listenerCount('click')).toBe(1);

    // Click: the feature is on both layers, but only the visible one is queried and it is reported once.
    map.setRenderedFeatures([
      { layerId: 'scored', id: 17 },
      { layerId: 'income', id: 17 },
    ]);
    map.fire('click', at);
    expect(w.onSelect).toHaveBeenCalledTimes(1);
    expect(w.onSelect).toHaveBeenLastCalledWith(17);
    expect(map.queryCalls.at(-1)?.layers).toEqual(['scored']);
    expect(w.selectedKeys()).toEqual([`${SOURCE}:17`]);

    // Hover: pointer cursor on a feature, reported once per change, cleared off a feature.
    map.fire('mousemove', at);
    map.fire('mousemove', at);
    expect(map.getCanvas().style.cursor).toBe('pointer');
    map.setRenderedFeatures([]);
    map.fire('mousemove', at);
    expect(map.getCanvas().style.cursor).toBe('');
    expect(w.onHover.mock.calls).toEqual([[17], [null]]);

    // Layer switch: the formerly active layer no longer takes part in picking.
    w.switchLayer('income');
    map.setRenderedFeatures([
      { layerId: 'scored', id: 18 },
      { layerId: 'income', id: 19 },
    ]);
    map.fire('mousemove', at);
    expect(map.getCanvas().style.cursor).toBe('pointer');
    expect(w.onHover).toHaveBeenLastCalledWith(19);
    map.fire('click', at);
    expect(w.onSelect).toHaveBeenCalledTimes(2);
    expect(w.onSelect).toHaveBeenLastCalledWith(19);
    expect(map.queryCalls.at(-1)?.layers).toEqual(['income']);
    expect(w.selectedKeys()).toEqual([`${SOURCE}:19`]);
    expect(map.getFeatureState({ source: SOURCE, id: 17 })['selected']).toBe(false);

    // Runtime values repaint through feature-state only.
    registry.setRuntimeValues(asMap(map), 'scored', { '17': 90, '18': 10, '19': 50 });
    const breaks = computeBreaks([0, 100], 5);
    if (breaks === null) throw new Error('expected breaks for a finite range');
    const classOf = (score: number): number => {
      const cls = scoreToLegendClass(score, breaks);
      return cls === 'no-data' ? -1 : cls;
    };
    expect(map.getFeatureState({ source: SOURCE, id: 17 })['class']).toBe(classOf(90));
    expect(w.selectedKeys()).toEqual([`${SOURCE}:19`]);

    // Style swap: everything on the map is gone, handlers stay, the shell re-mounts.
    const styleLoads = vi.fn();
    map.on('style.load', styleLoads);
    map.resetStyle();
    expect(styleLoads).toHaveBeenCalledTimes(1);
    expect(map.layerIds()).toEqual([]);
    expect(map.featureStates()).toEqual({});
    w.mountAll();
    expect(map.listenerCount('click')).toBe(1);
    expect(map.listenerCount('mousemove')).toBe(1);
    expect(map.listenerCount('mouseout')).toBe(1);
    expect(map.getLayoutProperty('income', 'visibility')).toBe('visible');
    expect(map.getLayoutProperty('scored', 'visibility')).toBe('none');
    expect(w.selectedKeys()).toEqual([`${SOURCE}:19`]);
    expect(map.getFeatureState({ source: SOURCE, id: 17 })['class']).toBe(classOf(90));
    expect(map.getFeatureState({ source: SOURCE, id: 19 })['class']).toBe(classOf(50));

    // Clicks still work after the swap, and an empty click clears.
    map.setRenderedFeatures([]);
    map.fire('click', at);
    expect(w.onClear).toHaveBeenCalledTimes(1);
    expect(w.onSelect).toHaveBeenCalledTimes(2);
    expect(w.stored.selectedId).toBeNull();
    expect(w.selectedKeys()).toEqual([]);

    map.setRenderedFeatures([{ layerId: 'income', id: 18 }]);
    map.fire('click', at);
    expect(w.onSelect).toHaveBeenCalledTimes(3);
    expect(w.onSelect).toHaveBeenLastCalledWith(18);

    // Final table: both keys correct on every feature.
    expect(map.featureStates()).toEqual({
      [`${SOURCE}:17`]: { class: classOf(90) },
      [`${SOURCE}:18`]: { class: classOf(10), selected: true },
      [`${SOURCE}:19`]: { class: classOf(50), selected: false },
    });
    expect(w.onSelect.mock.calls.map((c) => c[0])).toEqual([17, 19, 18]);
    expect(w.onClear).toHaveBeenCalledTimes(1);
    expect(w.stored.selectedId).toBe('18');
  });

  it('restores the stored selection on re-mount even when it was made before any mount', () => {
    const w = wire();
    w.stored.selectedId = '18';
    w.mountAll();
    expect(w.selectedKeys()).toEqual([`${SOURCE}:18`]);
    w.map.resetStyle();
    expect(w.selectedKeys()).toEqual([]);
    w.mountAll();
    expect(w.selectedKeys()).toEqual([`${SOURCE}:18`]);
  });

  it('stops delivering events after detach', () => {
    const w = wire();
    w.mountAll();
    const detach = w.attach();
    detach();
    expect(w.map.listenerCount('click')).toBe(0);
    w.map.setRenderedFeatures([{ layerId: 'scored', id: 17 }]);
    w.map.fire('click', at);
    expect(w.onSelect).not.toHaveBeenCalled();
    expect(w.onClear).not.toHaveBeenCalled();
  });
});

describe('layers and runtime values never add or remove map layers or sources (3.4, 3.9)', () => {
  function spies(map: FakeMap) {
    return {
      addLayer: vi.spyOn(map, 'addLayer'),
      removeLayer: vi.spyOn(map, 'removeLayer'),
      addSource: vi.spyOn(map, 'addSource'),
      removeSource: vi.spyOn(map, 'removeSource'),
      setLayoutProperty: vi.spyOn(map, 'setLayoutProperty'),
    };
  }

  it('registry.setVisible uses setLayoutProperty only', () => {
    const w = wire();
    w.mountAll();
    const s = spies(w.map);
    w.registry.setVisible(asMap(w.map), 'income', false);
    w.registry.setVisible(asMap(w.map), 'income', true);
    expect(s.setLayoutProperty.mock.calls).toEqual([
      ['income', 'visibility', 'none'],
      ['income', 'visibility', 'visible'],
    ]);
    expect(s.addLayer).not.toHaveBeenCalled();
    expect(s.removeLayer).not.toHaveBeenCalled();
    expect(s.addSource).not.toHaveBeenCalled();
    expect(s.removeSource).not.toHaveBeenCalled();
  });

  it('applyActiveLayer uses setLayoutProperty only and leaves outline layers alone', () => {
    const w = wire();
    w.mountAll();
    const s = spies(w.map);
    applyActiveLayer(asMap(w.map), w.registry, 'income');
    applyActiveLayer(asMap(w.map), w.registry, 'scored');
    applyActiveLayer(asMap(w.map), w.registry, null);
    const touched = new Set(s.setLayoutProperty.mock.calls.map((c) => c[0]));
    expect(touched).toEqual(new Set(['scored', 'income']));
    expect(s.addLayer).not.toHaveBeenCalled();
    expect(s.removeLayer).not.toHaveBeenCalled();
    expect(s.addSource).not.toHaveBeenCalled();
    expect(s.removeSource).not.toHaveBeenCalled();
  });

  it('setRuntimeValues adds or removes no layers or sources and touches no layout', () => {
    const w = wire();
    w.mountAll();
    const layersBefore = w.map.layerIds();
    const s = spies(w.map);
    w.registry.setRuntimeValues(asMap(w.map), 'scored', { '17': 1, '18': 50, '19': 99 });
    w.registry.setRuntimeValues(asMap(w.map), 'scored', {});
    expect(s.addLayer).not.toHaveBeenCalled();
    expect(s.removeLayer).not.toHaveBeenCalled();
    expect(s.addSource).not.toHaveBeenCalled();
    expect(s.removeSource).not.toHaveBeenCalled();
    expect(s.setLayoutProperty).not.toHaveBeenCalled();
    expect(w.map.layerIds()).toEqual(layersBefore);
  });

  it('keeps picking working after a runtime-value push', () => {
    const w = wire();
    w.mountAll();
    w.attach();
    w.registry.setRuntimeValues(asMap(w.map), 'scored', { '17': 90 });
    w.map.setRenderedFeatures([{ layerId: 'scored', id: 17 }]);
    w.map.fire('click', at);
    expect(w.onSelect).toHaveBeenCalledWith(17);
    expect(w.map.getFeatureState({ source: SOURCE, id: 17 })['selected']).toBe(true);
    expect(typeof w.map.getFeatureState({ source: SOURCE, id: 17 })['class']).toBe('number');
  });
});

describe('edge cases (none may throw)', () => {
  it('empty data', () => {
    const empty: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
    const w = wire({ data: empty });
    expect(() => {
      w.mountAll();
      w.attach();
      w.registry.setRuntimeValues(asMap(w.map), 'scored', { '17': 5 });
      w.switchLayer('income');
      w.outline.select(asMap(w.map), '17');
      w.map.fire('click', at);
      w.map.fire('mousemove', at);
      w.map.fire('mouseout', at);
      w.map.resetStyle();
      w.mountAll();
    }).not.toThrow();
    expect(w.onClear).toHaveBeenCalledTimes(1);
    expect(w.onSelect).not.toHaveBeenCalled();
    expect(w.map.featureStates()).toEqual({});
  });

  it('no layers registered', () => {
    const w = wire({ defs: [] });
    expect(() => {
      w.mountAll();
      w.attach();
      w.map.setRenderedFeatures([{ layerId: 'ghost', id: 17 }]);
      w.map.fire('click', at);
      w.map.fire('mousemove', at);
      w.map.fire('mouseout', at);
      w.map.resetStyle();
      w.mountAll();
      w.outline.select(asMap(w.map), '17');
    }).not.toThrow();
    expect(w.map.queryCalls).toEqual([]);
    expect(w.onSelect).not.toHaveBeenCalled();
    expect(w.onHover).not.toHaveBeenCalled();
    expect(w.onClear).toHaveBeenCalledTimes(1);
    expect(w.map.getCanvas().style.cursor).toBe('');
  });

  it('string ids are selected in the store, skipped by feature-state, and never throw', () => {
    const stringIds: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', id: 'zone-a', properties: {}, geometry: square(0, 0) },
        { type: 'Feature', id: 'zone-b', properties: {}, geometry: square(2, 0) },
      ],
    };
    const w = wire({ data: stringIds });
    expect(() => {
      w.mountAll();
      w.attach();
      w.registry.setRuntimeValues(asMap(w.map), 'scored', { 'zone-a': 40 });
      w.map.setRenderedFeatures([{ layerId: 'scored', id: 'zone-a' }]);
      w.map.fire('click', at);
      w.map.fire('mousemove', at);
      w.map.resetStyle();
      w.mountAll();
    }).not.toThrow();
    expect(w.onSelect).toHaveBeenCalledWith('zone-a');
    expect(w.stored.selectedId).toBe('zone-a');
    expect(w.map.featureStates()).toEqual({});
    expect(w.map.getCanvas().style.cursor).toBe('pointer');
  });

  it('a source removed mid-sequence', () => {
    const w = wire();
    w.mountAll();
    w.attach();
    w.map.setRenderedFeatures([{ layerId: 'scored', id: 17 }]);
    w.map.fire('click', at);
    expect(w.selectedKeys()).toEqual([`${SOURCE}:17`]);

    w.map.removeSource(SOURCE);
    const setState = vi.spyOn(w.map, 'setFeatureState');
    w.map.setRenderedFeatures([{ layerId: 'scored', id: 18 }]);
    expect(() => {
      w.map.fire('click', at);
      w.map.fire('mousemove', at);
      w.registry.setRuntimeValues(asMap(w.map), 'scored', { '17': 1 });
      w.switchLayer('income');
      w.outline.select(asMap(w.map), null);
      w.outline.select(asMap(w.map), '19');
    }).not.toThrow();
    // The outline writes nothing while its source is missing.
    expect(setState.mock.calls.some((c) => 'selected' in c[1])).toBe(false);
    expect(w.onSelect).toHaveBeenLastCalledWith(18);

    // Re-mounting brings the source back and the stored selection is outlined again.
    expect(() => w.mountAll()).not.toThrow();
    expect(w.map.getSource(SOURCE)).toBeDefined();
    expect(w.map.getFeatureState({ source: SOURCE, id: 18 })['selected']).toBe(true);
  });
});

// Feature: light-mode-layers-invisible. Shell wiring (schedulers) against a strict fake map.
// Validates: Requirements 2.1, 2.2, 3.1
describe('first load while the basemap is still loading', () => {
  const results = [{ adapterId: LAYERS_SOURCE_ID, data: layersFixtureData }] as unknown as readonly LoadResult<
    Record<string, unknown>
  >[];
  const area: AreaQuery = { kind: 'radius', center: [0, 0], radius: 5, unit: 'km' };

  function shell() {
    const rig = createLayersRig([
      { id: 'alpha', visibleByDefault: undefined },
      { id: 'beta', visibleByDefault: undefined },
    ]);
    rig.map.strictStyleLoading = true;
    const outline = newSelectionOutline();
    const guarded = (action: () => void) => (): boolean => {
      try {
        action();
        return true;
      } catch (e) {
        if (isStyleNotReadyError(e)) return false;
        throw e;
      }
    };
    const schedule = (action: () => void) => createMountScheduler(rig.map as unknown as MountSchedulerMap, guarded(action));
    const mount = schedule(() =>
      mountAllLayers(rig.asMap, {
        results,
        layerRegistry: rig.registry,
        selectionOutline: outline,
        activeLayerId: 'beta',
        selectedId: '2',
      }),
    );
    const draw = schedule(() => drawAreaOutline(rig.asMap, area, '#ff0000'));
    return { rig, mount, draw };
  }

  it('mounts layers, selection outline and area outline once tiles finish', () => {
    const { rig, mount, draw } = shell();
    const { map } = rig;
    map.setStyleLoaded(false);
    map.fire('style.load', { type: 'style.load' });
    mount.run();
    draw.run();
    expect(map.layerIds()).toEqual([]);
    map.setStyleLoaded(true); // idle
    expect(map.layerIds()).toEqual(expect.arrayContaining(['alpha', 'beta', OUTLINE_ID]));
    expect(map.layerIds().some((id) => id.startsWith('cl-selected-'))).toBe(true);
    expect(map.getFeatureState({ source: LAYERS_SOURCE_ID, id: 2 })['selected']).toBe(true);
    expect(map.getLayoutProperty('alpha', 'visibility')).toBe('none');
    expect(map.getLayoutProperty('beta', 'visibility')).not.toBe('none');
    expect((map.getSource(OUTLINE_ID) as unknown as { data: GeoJSON.FeatureCollection }).data.features).toHaveLength(1);
    mount.dispose();
    draw.dispose();
  });

  it('theme toggle while loading, then loaded: layers present once for the new generation', () => {
    const { rig, mount, draw } = shell();
    const { map } = rig;
    mount.run();
    draw.run();
    expect(map.layerIds()).toEqual(expect.arrayContaining(['alpha', 'beta', OUTLINE_ID]));
    map.setStyleLoaded(false); // new basemap starts loading
    map.resetStyle(); // setStyle: style.load fires, style not ready for layers
    expect(map.layerIds()).toEqual([]);
    map.setStyleLoaded(true);
    const ids = map.layerIds();
    for (const id of ['alpha', 'beta', OUTLINE_ID]) expect(ids.filter((x) => x === id)).toHaveLength(1);
    expect(map.getFeatureState({ source: LAYERS_SOURCE_ID, id: 2 })['selected']).toBe(true);
    // Two generations, one add per id in each.
    expect(rig.addLayerCalls.get('alpha')).toBeGreaterThanOrEqual(2);
    mount.dispose();
    draw.dispose();
  });
});
