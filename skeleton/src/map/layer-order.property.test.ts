import fc from 'fast-check';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { describe, expect, it } from 'vitest';
import type { LoadResult } from '../adapters/index';
import type { AreaQuery } from '../area/index';
import { clusterCountLayerId, clusterLayerId, labelLayerId } from '../layers/points';
import { createLayerRegistry } from '../layers/registry';
import { createSelectionOutline, HOVER_LAYER_PREFIX, SELECTION_LAYER_PREFIX } from '../layers/selection';
import type { LayerDef } from '../layers/types';
import { createFakeMap } from '../testing/fake-map';
import type { FakeLayerSpec } from '../testing/fake-map';
import { LAYERS_SOURCE_ID } from '../testing/light-mode-layers';
import {
  layerDefSetArb,
  styleLayersWithoutSymbolsArb,
  styleLayersWithSymbolsArb,
} from '../testing/ui-polish';
import { drawAreaOutline, mountAllLayers, OUTLINE_ID } from '../ui/mount-plan';
import { lightTokens } from '../ui/tokens';
import { createMapOverlayMounter } from './overlay';
import type { MapOverlaySpec } from './overlay';

// Feature: ui-polish, Property 4: Layer tiers. Fills stay below the first basemap label; points,
// icons, clusters and the area outline sit above every basemap layer, overlay layers above those,
// then hover, then selection layers on top; once, in order, and the same after style reloads.
// **Validates: Requirements 5.3, 5.4, 5.5, 5.6, 18.7**

const NUM_RUNS = 150;
const radius: AreaQuery = { kind: 'radius', center: [0, 10], radius: 5, unit: 'km' };
const OVERLAY_SOURCE = 'overlay-source';
const SELECTION_IDS = [
  `${SELECTION_LAYER_PREFIX}halo:${LAYERS_SOURCE_ID}`,
  `${SELECTION_LAYER_PREFIX}line:${LAYERS_SOURCE_ID}`,
  `${SELECTION_LAYER_PREFIX}circle:${LAYERS_SOURCE_ID}`,
];

/** Point features with integer ids, so clustering applies and the selection layers mount. */
const pointData: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [1, 2, 3].map((id) => ({
    type: 'Feature' as const,
    id,
    properties: { v: id * 10 },
    geometry: { type: 'Point' as const, coordinates: [id, 10] },
  })),
};
const results = [{ adapterId: LAYERS_SOURCE_ID, data: pointData }] as unknown as readonly LoadResult<
  Record<string, unknown>
>[];

/** Generated layer ids must not collide with the generated basemap ids (`base-N`). */
const baseDefsArb = layerDefSetArb().filter((defs) => defs.every((d) => !d.id.startsWith('base-')));

/** Points layers may also ask for a text label and for clusters. */
const defsArb: fc.Arbitrary<LayerDef[]> = baseDefsArb.chain((defs) =>
  fc
    .array(fc.record({ label: fc.boolean(), cluster: fc.boolean() }), { minLength: defs.length, maxLength: defs.length })
    .map((flavors) =>
      defs.map((def, i): LayerDef => {
        const flavor = flavors[i]!;
        if (def.type !== 'points') return def;
        return {
          ...def,
          ...(flavor.label ? { label: { property: 'v' } } : {}),
          ...(flavor.cluster ? { cluster: { maxZoom: 9, radiusPx: 50 } } : {}),
        };
      }),
    ),
);

interface Scenario {
  base: FakeLayerSpec[];
  defs: LayerDef[];
  outlineFirst: boolean;
  overlayFirst: boolean;
  overlayCount: number;
  hover: boolean;
  remounts: number;
}

const scenarioArb = (base: fc.Arbitrary<FakeLayerSpec[]>): fc.Arbitrary<Scenario> =>
  fc.record({
    base,
    defs: defsArb,
    outlineFirst: fc.boolean(),
    overlayFirst: fc.boolean(),
    overlayCount: fc.integer({ min: 0, max: 3 }),
    hover: fc.boolean(),
    remounts: fc.integer({ min: 0, max: 4 }),
  });

const overlayIdsFor = (count: number): string[] => Array.from({ length: count }, (_, i) => `overlay-path-${i}`);

function overlaySpec(count: number): MapOverlaySpec {
  const ids = overlayIdsFor(count);
  return {
    sources: { [OVERLAY_SOURCE]: pointData },
    layers: ids.map((id, i) =>
      i === ids.length - 1
        ? ({ id, type: 'symbol', source: OVERLAY_SOURCE } as const)
        : ({ id, type: 'circle', source: OVERLAY_SOURCE } as const),
    ),
  };
}

/** Mounts like the shell does, then replays `style.load` `remounts` times. Returns the stack after each step. */
function run(scenario: Scenario): string[][] {
  const { base, defs, outlineFirst, overlayFirst, overlayCount, hover, remounts } = scenario;
  const map = createFakeMap();
  map.setBaseLayers(base);
  const asMap = map as unknown as MapLibreMap;
  const registry = createLayerRegistry(lightTokens);
  for (const def of defs) registry.register(def);
  const selectionOutline = createSelectionOutline(lightTokens);
  const deps = { results, layerRegistry: registry, selectionOutline, activeLayerId: null, selectedId: null };
  const mounter = createMapOverlayMounter();
  const spec = overlaySpec(overlayCount);

  const mountData = (): void => {
    if (outlineFirst) {
      drawAreaOutline(asMap, radius, '#ff0000');
      mountAllLayers(asMap, deps);
    } else {
      mountAllLayers(asMap, deps);
      drawAreaOutline(asMap, radius, '#ff0000');
    }
  };
  const mountOverlay = (): void => {
    if (overlayCount > 0) mounter.mount(asMap, spec);
  };
  const mount = (): void => {
    if (overlayFirst) {
      mountOverlay();
      mountData();
    } else {
      mountData();
      mountOverlay();
    }
    if (hover) selectionOutline.hover(asMap, '1');
  };

  mount();
  const stacks = [map.layerIds()];
  map.on('style.load', mount);
  for (let i = 0; i < remounts; i++) {
    map.resetStyle();
    stacks.push(map.layerIds());
  }
  return stacks;
}

function checkStack(ids: readonly string[], scenario: Scenario, hasLabel: boolean): void {
  const { base, defs, outlineFirst, overlayCount } = scenario;
  const baseIds = base.map((l) => l.id);
  const at = (id: string): number => ids.indexOf(id);
  const overlayIds = overlayIdsFor(overlayCount);
  const fillIds = defs.filter((d) => d.type !== 'points').map((d) => d.id);
  const pointDefs = defs.filter((d) => d.type === 'points');
  // Creation order of the points family: per layer, the circle, its labels, then the cluster marker and count.
  const pointFamily = pointDefs.flatMap((d) => [
    d.id,
    ...(d.label === undefined ? [] : [labelLayerId(d.id)]),
    ...(d.cluster === undefined ? [] : [clusterLayerId(d.id), clusterCountLayerId(d.id)]),
  ]);
  const hoverIds = ids.filter((id) => id.startsWith(HOVER_LAYER_PREFIX));
  const selection = ids.filter((id) => id.startsWith(SELECTION_LAYER_PREFIX));
  const managed = [...fillIds, ...pointFamily, OUTLINE_ID, ...overlayIds, ...hoverIds, ...selection];

  // Once: no id repeats, nothing is missing, nothing extra is in the stack.
  expect(new Set(ids).size).toBe(ids.length);
  expect(selection).toEqual(SELECTION_IDS);
  // The hover layers are created with the selection layers, whether or not anything is hovered.
  expect(hoverIds).toHaveLength(2);
  for (const id of managed) expect(ids).toContain(id);
  expect(ids).toHaveLength(baseIds.length + managed.length);
  // Basemap layers keep their relative order.
  expect(ids.filter((id) => baseIds.includes(id))).toEqual([...baseIds]);

  const topBase = baseIds.length === 0 ? -1 : Math.max(...baseIds.map(at));
  if (hasLabel) {
    // Fills stay below the first basemap label.
    const firstLabel = Math.min(...base.filter((l) => l.type === 'symbol').map((l) => at(l.id)));
    for (const id of fillIds) expect(at(id)).toBeLessThan(firstLabel);
  } else {
    for (const id of fillIds) expect(at(id)).toBeGreaterThan(topBase);
  }
  // Fills keep registration order.
  expect(ids.filter((id) => fillIds.includes(id))).toEqual(fillIds);

  // Data-top tier: the points family and the area outline sit above every basemap layer, even those after the first label.
  for (const id of [...pointFamily, OUTLINE_ID]) expect(at(id)).toBeGreaterThan(topBase);
  expect(ids.filter((id) => pointFamily.includes(id))).toEqual(pointFamily);
  if (pointFamily.length > 0) {
    // The outline and the points family keep the order they were created in.
    if (outlineFirst) expect(at(OUTLINE_ID)).toBeLessThan(at(pointFamily[0]!));
    else expect(at(OUTLINE_ID)).toBeGreaterThan(at(pointFamily[pointFamily.length - 1]!));
  }

  // Overlay tier: spec order, above every data-top layer.
  expect(ids.filter((id) => overlayIds.includes(id))).toEqual(overlayIds);
  for (const overlay of overlayIds) {
    for (const id of [...pointFamily, OUTLINE_ID]) expect(at(overlay)).toBeGreaterThan(at(id));
  }

  const topMode = pointFamily.length > 0 || overlayCount > 0;
  if (topMode) {
    // Hover, then selection, are the last layers of the stack.
    expect(ids.slice(ids.length - hoverIds.length - selection.length)).toEqual([...hoverIds, ...selection]);
  } else {
    // Fills only: the selection layers keep today's placement above the fills and below the first label.
    for (const sel of selection) {
      for (const id of fillIds) expect(at(sel)).toBeGreaterThan(at(id));
      if (hasLabel) {
        const firstLabel = Math.min(...base.filter((l) => l.type === 'symbol').map((l) => at(l.id)));
        expect(at(sel)).toBeLessThan(firstLabel);
      } else {
        // No label layer: the selection goes to the top of the stack, above the outline too.
        expect(at(sel)).toBeGreaterThan(at(OUTLINE_ID));
      }
    }
    for (const id of hoverIds) {
      for (const sel of selection) expect(at(id)).toBeLessThan(at(sel));
      for (const fill of fillIds) expect(at(id)).toBeGreaterThan(at(fill));
    }
  }
}

function verify(scenario: Scenario, hasLabel: boolean): void {
  const stacks = run(scenario);
  for (const stack of stacks) checkStack(stack, scenario, hasLabel);
  // Every re-mount reproduces the first stack exactly.
  for (const stack of stacks) expect(stack).toEqual(stacks[0]);
}

describe('Property 4: layer order', () => {
  it('keeps fills below the first label, and points, outline, overlay, hover and selection above all basemap layers, once and in order', () => {
    fc.assert(
      fc.property(scenarioArb(styleLayersWithSymbolsArb), (scenario) => verify(scenario, true)),
      { numRuns: NUM_RUNS },
    );
  });

  it('keeps the same tiers when the style has no label layer', () => {
    fc.assert(
      fc.property(scenarioArb(styleLayersWithoutSymbolsArb), (scenario) => verify(scenario, false)),
      { numRuns: NUM_RUNS },
    );
  });
});
