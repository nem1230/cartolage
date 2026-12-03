import fc from 'fast-check';
import { createFakeMap, type FakeMap, type FakeRenderedFeature } from './fake-map';

/** Layer ids a scenario can use. All are invented. */
export const PICK_LAYER_NAMES = ['l0', 'l1', 'l2', 'l3', 'l4'] as const;

/** A layer id that is never interactive (for example a decoration layer). */
export const PICK_OTHER_LAYER = 'decor';

export type PickVisibility = 'none' | 'visible' | undefined;

export interface PickLayerSpec {
  name: string;
  /** False means the layer was never added to the map. */
  onMap: boolean;
  visibility: PickVisibility;
}

export interface PickFeatureSpec {
  /** Layer that reports the feature. */
  layerId: string;
  /** Raw `feature.id` (an integer, 0 included). */
  id?: number | undefined;
  /** String or number carried in `properties.id`. */
  propId?: string | number | undefined;
  /** When there is no `propId`, report `properties: null` instead of leaving it unset. */
  nullProps: boolean;
}

export interface PickScenario {
  layers: PickLayerSpec[];
  /** The argument to `pickFeatureId`: may repeat ids, and may name layers that are not on the map. */
  interactiveIds: string[];
  /** Rendered features, topmost first. */
  features: PickFeatureSpec[];
  ignoreLayersOption: boolean;
}

const arbVisibility: fc.Arbitrary<PickVisibility> = fc.constantFrom<PickVisibility>('none', 'visible', undefined);

const arbLayerSpecs: fc.Arbitrary<PickLayerSpec[]> = fc
  .tuple(...PICK_LAYER_NAMES.map(() => fc.tuple(fc.boolean(), arbVisibility, fc.nat({ max: 5 }))))
  .map((rows) =>
    rows.map(([flag, visibility, dice], i) => ({
      name: PICK_LAYER_NAMES[i] as string,
      // Mostly on the map; sometimes missing.
      onMap: flag || dice > 0,
      visibility,
    })),
  );

const arbFeatureSpec: fc.Arbitrary<PickFeatureSpec> = fc.record({
  layerId: fc.constantFrom<string>(...PICK_LAYER_NAMES, PICK_OTHER_LAYER),
  // Small id space so several layers report the same id. 0 is included.
  id: fc.option(fc.integer({ min: 0, max: 3 }), { nil: undefined }),
  propId: fc.option(fc.oneof(fc.constantFrom('a', 'b'), fc.integer({ min: 0, max: 3 })), { nil: undefined }),
  nullProps: fc.boolean(),
});

export const arbPickScenario: fc.Arbitrary<PickScenario> = fc.record({
  layers: arbLayerSpecs,
  interactiveIds: fc.array(fc.constantFrom<string>(...PICK_LAYER_NAMES), { minLength: 0, maxLength: 7 }),
  features: fc.array(arbFeatureSpec, { minLength: 0, maxLength: 8 }),
  ignoreLayersOption: fc.boolean(),
});

/** Sort keys for `permuteBy`; long enough for every generated list. */
export const arbPermutationKeys: fc.Arbitrary<number[]> = fc.array(fc.nat(), { minLength: 8, maxLength: 8 });

/** Reorders `items` by `keys` (stable, ties keep their original order). */
export function permuteBy<T>(items: readonly T[], keys: readonly number[]): T[] {
  return items
    .map((item, index) => ({ item, index, key: keys[index] ?? 0 }))
    .sort((a, b) => a.key - b.key || a.index - b.index)
    .map((entry) => entry.item);
}

/** The id the scenario's feature carries: `id`, else `propId`, else none. */
export function scenarioFeatureId(feature: PickFeatureSpec): string | number | undefined {
  return feature.id !== undefined ? feature.id : feature.propId;
}

/** Layer ids that are interactive, on the map, and not hidden. */
export function visibleLayerIds(scenario: PickScenario): Set<string> {
  const out = new Set<string>();
  for (const name of scenario.interactiveIds) {
    const spec = scenario.layers.find((l) => l.name === name);
    if (spec !== undefined && spec.onMap && spec.visibility !== 'none') out.add(name);
  }
  return out;
}

/** Ids carried by features on visible layers, and ids carried only by other layers. */
export function visibleAndHiddenOnlyIds(scenario: PickScenario): {
  visible: Set<string | number>;
  hiddenOnly: Set<string | number>;
} {
  const live = visibleLayerIds(scenario);
  const visible = new Set<string | number>();
  const elsewhere = new Set<string | number>();
  for (const feature of scenario.features) {
    const id = scenarioFeatureId(feature);
    if (id === undefined) continue;
    (live.has(feature.layerId) ? visible : elsewhere).add(id);
  }
  const hiddenOnly = new Set([...elsewhere].filter((id) => !visible.has(id)));
  return { visible, hiddenOnly };
}

/** Builds a fake map holding the scenario's layers and rendered features. */
export function buildPickMap(scenario: PickScenario): FakeMap {
  const map = createFakeMap();
  map.addSource('src', { type: 'geojson' });
  for (const layer of scenario.layers) {
    if (!layer.onMap) continue;
    map.addLayer({
      id: layer.name,
      type: 'fill',
      source: 'src',
      layout: layer.visibility === undefined ? {} : { visibility: layer.visibility },
    });
  }
  map.addLayer({ id: PICK_OTHER_LAYER, type: 'line', source: 'src' });
  map.ignoreLayersOption = scenario.ignoreLayersOption;
  const rendered: FakeRenderedFeature[] = scenario.features.map((f) => ({
    layerId: f.layerId,
    ...(f.id !== undefined ? { id: f.id } : {}),
    properties: f.propId !== undefined ? { id: f.propId } : f.nullProps ? null : undefined,
  }));
  map.setRenderedFeatures(rendered);
  return map;
}
