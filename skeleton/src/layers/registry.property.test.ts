import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { lightTokens } from '../ui/tokens';
import { createLayerRegistry } from './registry';
import { DuplicateLayerError } from './types';
import type { LayerDef } from './types';

const layerDefArb = (id: fc.Arbitrary<string>): fc.Arbitrary<LayerDef> =>
  fc.record({
    id,
    source: fc.string({ minLength: 1, maxLength: 8 }),
    type: fc.constantFrom('choropleth' as const, 'points' as const),
    legend: fc.record({ title: fc.string({ maxLength: 12 }) }),
  });

const idArb = fc.string({ minLength: 1, maxLength: 12 });

describe('layer registry properties', () => {
  // Feature: skeleton-core, Property 20: Duplicate layer ids are rejected
  // **Validates: Requirements 4.2**
  it('rejects duplicate ids, naming the id, and leaves list() unchanged', () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(idArb, { minLength: 1, maxLength: 8 }).chain((ids) =>
          fc.tuple(
            fc.tuple(...ids.map((id) => layerDefArb(fc.constant(id)))),
            fc.nat({ max: ids.length - 1 }),
            layerDefArb(fc.constant(ids[0] as string)),
          ),
        ),
        ([defs, dupIndex, dupTemplate]) => {
          const registry = createLayerRegistry(lightTokens);
          for (const def of defs) registry.register(def);
          expect(registry.list().map((d) => d.id)).toEqual(defs.map((d) => d.id));

          const dupId = (defs[dupIndex] as LayerDef).id;
          const before = registry.list();
          let caught: unknown;
          try {
            registry.register({ ...dupTemplate, id: dupId });
          } catch (e) {
            caught = e;
          }
          expect(caught).toBeInstanceOf(DuplicateLayerError);
          expect((caught as DuplicateLayerError).layerId).toBe(dupId);
          expect((caught as DuplicateLayerError).message).toContain(dupId);
          expect(registry.list()).toEqual(before);
          expect(registry.list().filter((d) => d.id === dupId)).toHaveLength(1);
        },
      ),
      { numRuns: 100 },
    );
  });
});
