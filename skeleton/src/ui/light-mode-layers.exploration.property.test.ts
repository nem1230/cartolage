import fc from 'fast-check';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { describe, expect, it } from 'vitest';
import { areaOutline } from '../area/index';
import type { AreaQuery } from '../area/index';
import { applyActiveLayer, resolveActiveLayerId } from '../layers/active-layer';
import { createLayerRegistry } from '../layers/registry';
import { createSelectionOutline } from '../layers/selection';
import type { LayerDef } from '../layers/types';
import { createFakeMap } from '../testing/fake-map';
import type { FakeMap } from '../testing/fake-map';
import {
  legacyApplyPickedLayerEffect,
  legacyAreaOutlineEffect,
  legacyMountEffect,
  OUTLINE_ID,
} from './mount-gating.legacy';
import type { LegacyMountState, LegacyResult } from './mount-gating.legacy';
import { createMountScheduler, isStyleNotReadyError } from '../map/mount-scheduler';
import type { MountScheduler, MountSchedulerMap } from '../map/mount-scheduler';
import type { LoadResult } from '../adapters/index';
import { drawAreaOutline, mountAllLayers } from './mount-plan';
import { lightTokens } from './tokens';

// Bug condition exploration for light-mode-layers-invisible (H1).
// Scenarios (a), (b), (c) run against FakeMap while isStyleLoaded() is false, twice:
//  - legacy gating (the original AppShell code): asserts the bug state still occurs, which
//    records the original bug (these were the expected failures in task 1);
//  - scheduler path (mountAllLayers / drawAreaOutline through createMountScheduler, with
//    strictStyleLoading on so the retry path runs): asserts the expected behavior and passes.
// The control (d) passes on both.
// Feature: light-mode-layers-invisible, Property 1: Bug Condition
// **Validates: Requirements 2.1, 2.2**

const SOURCE = 'areas';
const asMap = (m: FakeMap): MapLibreMap => m as unknown as MapLibreMap;

const data: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      id: 1,
      properties: { v: 10 },
      geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]] },
    },
    {
      type: 'Feature',
      id: 2,
      properties: { v: 20 },
      geometry: { type: 'Polygon', coordinates: [[[2, 0], [3, 0], [3, 1], [2, 1], [2, 0]]] },
    },
  ],
};
const result: LegacyResult = { adapterId: SOURCE, data };

const layerIdsArb = fc
  .uniqueArray(fc.stringMatching(/^[a-z]{3,8}$/), { minLength: 2, maxLength: 4 })
  .filter((ids) => !ids.includes(OUTLINE_ID));

const radiusAreaArb = fc.record({
  kind: fc.constant('radius' as const),
  center: fc.tuple(fc.double({ min: -112.5, max: -111.5, noNaN: true }), fc.double({ min: 33, max: 34, noNaN: true })),
  radius: fc.integer({ min: 1, max: 60 }),
  unit: fc.constantFrom('mi' as const, 'km' as const),
}) as fc.Arbitrary<AreaQuery>;

interface Rig {
  map: FakeMap;
  state: LegacyMountState;
  ids: string[];
}

function rig(ids: string[]): Rig {
  const map = createFakeMap();
  // FakeMap sources have no setData; add the minimum the shell relies on.
  const addSource = map.addSource.bind(map);
  map.addSource = (id, spec) => {
    addSource(id, spec);
    const src = map.getSource(id) as Record<string, unknown>;
    src.setData = (d: unknown) => {
      src.data = d;
    };
    return map;
  };
  (map as unknown as { setPaintProperty: () => void }).setPaintProperty = () => undefined;

  const registry = createLayerRegistry(lightTokens);
  for (const id of ids) {
    const def: LayerDef = { id, source: SOURCE, type: 'choropleth', property: 'v', legend: { title: id } };
    registry.register(def);
  }
  const state: LegacyMountState = {
    results: [],
    layerRegistry: registry,
    selectionOutline: createSelectionOutline(lightTokens),
    activeLayerId: null,
    selectedId: null,
  };
  return { map, state, ids };
}

const visibleDataLayers = (r: Rig): string[] =>
  r.ids.filter((id) => r.map.getLayer(id) !== undefined && r.map.getLayoutProperty(id, 'visibility') !== 'none');

describe('light-mode-layers exploration: legacy gating still shows the original bug', () => {
  it('(a) legacy: data arrives after style.load while isStyleLoaded() is false: nothing is mounted', () => {
    fc.assert(
      fc.property(layerIdsArb, (ids) => {
        const r = rig(ids);
        r.map.setStyleLoaded(false);
        let cleanup = legacyMountEffect(asMap(r.map), () => r.state);
        r.map.fire('style.load', { type: 'style.load' }); // fires once, no data yet
        cleanup();
        r.state = { ...r.state, results: [result] }; // adapter resolves, effect re-runs
        cleanup = legacyMountEffect(asMap(r.map), () => r.state);
        const present = r.map.layerIds();
        cleanup();
        expect(present).toEqual([]);
      }),
    );
  });

  it('(b) legacy: picking another layer while loading: the pick is dropped', () => {
    fc.assert(
      fc.property(layerIdsArb, fc.nat(), (ids, n) => {
        const r = rig(ids);
        r.state = { ...r.state, results: [result] };
        const cleanup = legacyMountEffect(asMap(r.map), () => r.state); // loaded: mounts, first layer active
        const picked = ids[1 + (n % (ids.length - 1))] as string;
        r.map.setStyleLoaded(false);
        r.state = { ...r.state, activeLayerId: picked };
        legacyApplyPickedLayerEffect(asMap(r.map), r.state.layerRegistry, picked);
        cleanup();
        expect(visibleDataLayers(r)).not.toEqual([picked]);
      }),
    );
  });

  it('(c) legacy: area changes while loading: the outline source keeps the stale outline', () => {
    fc.assert(
      fc.property(radiusAreaArb, radiusAreaArb, (first, second) => {
        fc.pre(JSON.stringify(areaOutline(first)) !== JSON.stringify(areaOutline(second)));
        const r = rig(['only', 'other']);
        let cleanup = legacyAreaOutlineEffect(asMap(r.map), first, '#f00');
        r.map.setStyleLoaded(false);
        cleanup();
        cleanup = legacyAreaOutlineEffect(asMap(r.map), second, '#f00');
        const src = r.map.getSource(OUTLINE_ID) as { data?: GeoJSON.FeatureCollection } | undefined;
        cleanup();
        expect(src?.data?.features[0]).not.toEqual(areaOutline(second));
      }),
    );
  });

  it('(d) control: data present before style.load mounts every layer', () => {
    fc.assert(
      fc.property(layerIdsArb, (ids) => {
        const r = rig(ids);
        r.state = { ...r.state, results: [result] };
        r.map.setStyleLoaded(false);
        const cleanup = legacyMountEffect(asMap(r.map), () => r.state); // skipped: not loaded
        r.map.setStyleLoaded(true);
        r.map.fire('style.load', { type: 'style.load' });
        const present = r.map.layerIds();
        cleanup();
        expect(present).toEqual(expect.arrayContaining(ids));
        expect(visibleDataLayers(r)).toEqual([ids[0]]);
      }),
    );
  });
});

// Scheduler path: same scenarios, expected behavior, strictStyleLoading on.
const results: readonly LoadResult<Record<string, unknown>>[] = [
  { adapterId: SOURCE, data } as unknown as LoadResult<Record<string, unknown>>,
];

/** Wraps an action so MapLibre's not-ready error becomes `false` (retry), like AppShell. */
const guarded = (action: () => void) => (): boolean => {
  try {
    action();
    return true;
  } catch (e) {
    if (isStyleNotReadyError(e)) return false;
    throw e;
  }
};
const schedule = (map: FakeMap, action: () => void): MountScheduler =>
  createMountScheduler(map as unknown as MountSchedulerMap, guarded(action));

describe('light-mode-layers exploration: scheduler path mounts once the style accepts layers', () => {
  it('(a) data arrives after style.load while isStyleLoaded() is false: every layer is mounted', () => {
    fc.assert(
      fc.property(layerIdsArb, (ids) => {
        const r = rig(ids);
        r.map.strictStyleLoading = true;
        r.map.setStyleLoaded(false);
        r.map.fire('style.load', { type: 'style.load' }); // fires once, no data yet
        const scheduler = schedule(r.map, () =>
          mountAllLayers(asMap(r.map), {
            results,
            layerRegistry: r.state.layerRegistry,
            selectionOutline: r.state.selectionOutline,
            activeLayerId: null,
            selectedId: null,
          }),
        );
        scheduler.run(); // not ready: retries
        expect(r.map.layerIds()).toEqual([]);
        r.map.setStyleLoaded(true); // tiles finish: idle
        const present = r.map.layerIds();
        scheduler.dispose();
        expect(present).toEqual(expect.arrayContaining(ids));
        expect(present.filter((id) => ids.includes(id))).toHaveLength(ids.length);
        expect(visibleDataLayers(r)).toEqual([ids[0]]);
      }),
    );
  });

  it('(b) picking another layer while loading: only the picked layer is visible', () => {
    fc.assert(
      fc.property(layerIdsArb, fc.nat(), (ids, n) => {
        const r = rig(ids);
        r.map.strictStyleLoading = true;
        mountAllLayers(asMap(r.map), {
          results,
          layerRegistry: r.state.layerRegistry,
          selectionOutline: r.state.selectionOutline,
          activeLayerId: null,
          selectedId: null,
        });
        const picked = ids[1 + (n % (ids.length - 1))] as string;
        r.map.setStyleLoaded(false);
        const scheduler = schedule(r.map, () =>
          applyActiveLayer(asMap(r.map), r.state.layerRegistry, resolveActiveLayerId(r.state.layerRegistry.list(), picked)),
        );
        scheduler.run();
        r.map.setStyleLoaded(true);
        scheduler.dispose();
        expect(visibleDataLayers(r)).toEqual([picked]);
      }),
    );
  });

  it('(c) area changes while loading: the outline source holds the new outline', () => {
    fc.assert(
      fc.property(radiusAreaArb, radiusAreaArb, (first, second) => {
        fc.pre(JSON.stringify(areaOutline(first)) !== JSON.stringify(areaOutline(second)));
        const r = rig(['only', 'other']);
        r.map.strictStyleLoading = true;
        drawAreaOutline(asMap(r.map), first, '#f00');
        r.map.setStyleLoaded(false);
        const scheduler = schedule(r.map, () => drawAreaOutline(asMap(r.map), second, '#f00'));
        scheduler.run();
        r.map.setStyleLoaded(true);
        const src = r.map.getSource(OUTLINE_ID) as { data?: GeoJSON.FeatureCollection } | undefined;
        scheduler.dispose();
        expect(src?.data?.features[0]).toEqual(areaOutline(second));
      }),
    );
  });

  it('(c2) outline first drawn while loading is added once the style accepts it', () => {
    fc.assert(
      fc.property(radiusAreaArb, (area) => {
        const r = rig(['only', 'other']);
        r.map.strictStyleLoading = true;
        r.map.setStyleLoaded(false);
        const scheduler = schedule(r.map, () => drawAreaOutline(asMap(r.map), area, '#f00'));
        scheduler.run();
        expect(r.map.getSource(OUTLINE_ID)).toBeUndefined();
        r.map.setStyleLoaded(true);
        const src = r.map.getSource(OUTLINE_ID) as { data?: GeoJSON.FeatureCollection } | undefined;
        scheduler.dispose();
        expect(src?.data?.features[0]).toEqual(areaOutline(area));
      }),
    );
  });
});
