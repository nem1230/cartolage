import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  arbPermutationKeys,
  arbPickScenario,
  buildPickMap,
  permuteBy,
  visibleAndHiddenOnlyIds,
  visibleLayerIds,
  type PickScenario,
} from '../testing/pick-scenario';
import { pickFeatureId } from './pick';

// Feature: map-feature-click-fix, Property 6: Visible Layers Only, One Result
// Validates: Requirements 2.6, 3.7

const POINT = { x: 4, y: 7 };

function pick(scenario: PickScenario): string | number | null {
  return pickFeatureId(buildPickMap(scenario), POINT, scenario.interactiveIds);
}

describe('pickFeatureId visible-layer property', () => {
  it('never returns an id found only on hidden layers, and returns null or one string/number', () => {
    fc.assert(
      fc.property(arbPickScenario, (scenario) => {
        const result = pick(scenario);
        const { visible, hiddenOnly } = visibleAndHiddenOnlyIds(scenario);

        if (result !== null) {
          expect(['string', 'number']).toContain(typeof result);
          expect(visible.has(result)).toBe(true);
          expect(hiddenOnly.has(result)).toBe(false);
        }
        // Nothing visible carries an id: the result must be null.
        if (visible.size === 0) expect(result).toBeNull();
        // No visible layer at all: the engine is never asked.
        if (visibleLayerIds(scenario).size === 0) {
          expect(buildPickMap(scenario).queryCalls).toHaveLength(0);
        }
      }),
    );
  });

  it('gives the same result for the same input', () => {
    fc.assert(
      fc.property(arbPickScenario, (scenario) => {
        const map = buildPickMap(scenario);
        const first = pickFeatureId(map, POINT, scenario.interactiveIds);
        const second = pickFeatureId(map, POINT, scenario.interactiveIds);
        expect(second).toBe(first);
        expect(pick(scenario)).toBe(first);
      }),
    );
  });

  it('returns the one shared id for any order of features and of layer ids', () => {
    const arbSharedId = fc.oneof(fc.integer({ min: 0, max: 3 }), fc.constantFrom('a', 'b'));
    fc.assert(
      fc.property(
        arbPickScenario,
        arbSharedId,
        fc.boolean(),
        arbPermutationKeys,
        arbPermutationKeys,
        (base, shared, viaProps, featureKeys, layerKeys) => {
          const live = visibleLayerIds(base);
          // Every feature on a visible layer carries `shared`. Others stay as generated.
          const features = base.features.map((f) =>
            live.has(f.layerId)
              ? {
                  layerId: f.layerId,
                  nullProps: false,
                  ...(typeof shared === 'number' && !viaProps
                    ? { id: shared }
                    : { propId: shared }),
                }
              : f,
          );
          const scenario: PickScenario = { ...base, features };
          const expected = features.some((f) => live.has(f.layerId)) ? shared : null;

          const permuted: PickScenario = {
            ...scenario,
            features: permuteBy(features, featureKeys),
            interactiveIds: permuteBy(scenario.interactiveIds, layerKeys),
          };
          expect(pick(scenario)).toBe(expected);
          expect(pick(permuted)).toBe(expected);
        },
      ),
    );
  });
});

describe('pickFeatureId visible-layer examples', () => {
  it('returns id 0 (falsy but valid) from a visible layer and ignores a hidden layer', () => {
    const scenario: PickScenario = {
      layers: [
        { name: 'l0', onMap: true, visibility: 'none' },
        { name: 'l1', onMap: true, visibility: 'visible' },
        { name: 'l2', onMap: true, visibility: undefined },
        { name: 'l3', onMap: true, visibility: undefined },
        { name: 'l4', onMap: true, visibility: undefined },
      ],
      interactiveIds: ['l0', 'l1'],
      features: [
        { layerId: 'l0', id: 3, nullProps: false },
        { layerId: 'l1', id: 0, nullProps: false },
      ],
      ignoreLayersOption: true,
    };
    expect(pick(scenario)).toBe(0);
  });
});
