import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { createFakeMap, type FakeLayerSpec, type FakeMap } from '../testing/fake-map';
import { anyStyleLayersArb, hexColorArb } from '../testing/ui-polish';
import type { BasemapOverrides } from '../ui/tokens';
import { applyBasemapOverrides } from './basemap-overrides';
import { attachBasemapOverrides } from './basemap-style';

// Feature: ui-polish, Property 5: Basemap overrides never throw on missing targets
// **Validates: Requirements 2.7, 5.1, 5.2**

const NUM_RUNS = 100;
const asMap = (m: FakeMap): MapLibreMap => m as unknown as MapLibreMap;

/** Paint properties each style layer type accepts. Anything else is rejected, as MapLibre does. */
const VALID_PAINT: Readonly<Record<string, readonly string[]>> = {
  background: ['background-color'],
  fill: ['fill-color', 'fill-opacity'],
  line: ['line-color'],
};

/** A fake map whose `setPaintProperty` also throws for a property the layer type does not have. */
function createStrictMap(layers: readonly FakeLayerSpec[]): FakeMap {
  const map = createFakeMap();
  map.setBaseLayers(layers);
  const setPaint = map.setPaintProperty.bind(map);
  map.setPaintProperty = (id, name, value) => {
    const layer = map.getLayer(id);
    if (layer !== undefined && !(VALID_PAINT[layer.type] ?? []).includes(name)) {
      throw new Error(`Layer "${id}" has no paint property "${name}".`);
    }
    return setPaint(id, name, value);
  };
  return map;
}

const LAYER_ID_POOL: readonly string[] = [
  ...Array.from({ length: 14 }, (_, i) => `base-${i}`),
  'ghost-a',
  'ghost-b',
];

const valueArb = fc.oneof(hexColorArb, fc.double({ min: 0, max: 1, noNaN: true }));

/** Override maps whose keys mix style layer ids (some missing) and whose properties mix valid and invalid. */
const overridesArb: fc.Arbitrary<BasemapOverrides> = fc.dictionary(
  fc.constantFrom(...LAYER_ID_POOL),
  fc.dictionary(
    fc.constantFrom('fill-color', 'line-color', 'background-color', 'fill-opacity', 'text-color', 'bogus'),
    valueArb,
    { maxKeys: 4 },
  ),
  { maxKeys: 8 },
);

interface Expected {
  layerId: string;
  name: string;
  value: unknown;
}

/** The entries of `overrides` whose layer exists in `layers` and whose property that layer type accepts. */
function expectedEntries(overrides: BasemapOverrides, layers: readonly FakeLayerSpec[]): Expected[] {
  const out: Expected[] = [];
  for (const [layerId, props] of Object.entries(overrides)) {
    const layer = layers.find((l) => l.id === layerId);
    if (layer === undefined) continue;
    for (const [name, value] of Object.entries(props)) {
      if ((VALID_PAINT[layer.type] ?? []).includes(name)) out.push({ layerId, name, value });
    }
  }
  return out;
}

const keyOf = (e: { layerId: string; name: string }): string => `${e.layerId}\u0000${e.name}`;

describe('Property 5: Basemap overrides never throw on missing targets', () => {
  it('applies every entry whose layer and property exist, skips the rest, and leaves the layers intact', () => {
    fc.assert(
      fc.property(anyStyleLayersArb, overridesArb, (layers, overrides) => {
        const map = createStrictMap(layers);
        const before = map.layerIds();

        expect(() => applyBasemapOverrides(asMap(map), overrides)).not.toThrow();

        const expected = expectedEntries(overrides, layers);
        expect(map.paintCalls.map(keyOf).sort()).toEqual(expected.map(keyOf).sort());
        for (const e of expected) expect(map.getPaintProperty(e.layerId, e.name)).toBe(e.value);
        expect(map.layerIds()).toEqual(before);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('applies on every style.load, from resets and replays alike, until detached', () => {
    fc.assert(
      fc.property(
        anyStyleLayersArb,
        overridesArb,
        fc.array(fc.constantFrom('reset', 'replay'), { minLength: 1, maxLength: 6 }),
        (layers, overrides, events) => {
          const map = createStrictMap(layers);
          const detach = attachBasemapOverrides(asMap(map), () => overrides);
          const expected = expectedEntries(overrides, layers);

          for (const event of events) {
            const callsBefore = map.paintCalls.length;
            expect(() => (event === 'reset' ? map.resetStyle() : map.replayStyleLoad())).not.toThrow();
            expect(map.paintCalls.slice(callsBefore).map(keyOf).sort()).toEqual(expected.map(keyOf).sort());
            for (const e of expected) expect(map.getPaintProperty(e.layerId, e.name)).toBe(e.value);
          }
          expect(map.paintCalls).toHaveLength(events.length * expected.length);

          detach();
          expect(map.listenerCount('style.load')).toBe(0);
          const callsBefore = map.paintCalls.length;
          map.resetStyle();
          expect(map.paintCalls).toHaveLength(callsBefore);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  it("uses the current theme's override set after each theme switch", () => {
    fc.assert(
      fc.property(
        anyStyleLayersArb,
        fc.record({ light: overridesArb, night: overridesArb }),
        fc.array(fc.constantFrom<'light' | 'night'>('light', 'night'), { minLength: 1, maxLength: 6 }),
        (layers, sets, switches) => {
          const map = createStrictMap(layers);
          let theme: 'light' | 'night' = 'light';
          attachBasemapOverrides(asMap(map), () => sets[theme]);

          for (const next of switches) {
            theme = next;
            const callsBefore = map.paintCalls.length;
            expect(() => map.resetStyle()).not.toThrow();

            const expected = expectedEntries(sets[theme], layers);
            expect(map.paintCalls.slice(callsBefore).map(keyOf).sort()).toEqual(expected.map(keyOf).sort());
            const applied = new Map(expected.map((e) => [keyOf(e), e.value]));
            // The reset style starts from the base paint, so only the current theme's entries differ from it.
            for (const layer of layers) {
              for (const name of VALID_PAINT[layer.type] ?? []) {
                const key = keyOf({ layerId: layer.id, name });
                const want = applied.has(key) ? applied.get(key) : layer.paint?.[name];
                expect(map.getPaintProperty(layer.id, name)).toBe(want);
              }
            }
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
