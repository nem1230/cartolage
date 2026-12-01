import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { arbCollectionOps, COLLECTION_BUCKETS } from '../testing/collection';
import { addItem, createCollection, moveItem, removeItem } from './collection';
import type { Collection, Result } from './types';

// Feature: skeleton-core, Property 15: Collection operations preserve the item set (RP5)
// **Validates: Requirements 6.2, 6.3, 6.4, 6.5, 6.6, 6.7**
describe('Property 15: Collection operations preserve the item set (RP5)', () => {
  it('matches a reference model, keeps ids unique, and leaves the collection untouched on error', () => {
    fc.assert(
      fc.property(arbCollectionOps, (ops) => {
        let c: Collection<string> = createCollection<string>(COLLECTION_BUCKETS);
        // Reference model: bucket id -> ordered ids.
        const model = new Map<string, string[]>(COLLECTION_BUCKETS.map((b) => [b.id, []]));
        const added: string[] = [];
        const removed: string[] = [];
        const modelHas = (id: string): boolean => [...model.values()].some((l) => l.includes(id));

        for (const op of ops) {
          const before = structuredClone(c);
          let result: Result<Collection<string>, unknown>;
          let expectOk: boolean;
          let landing: { bucketId: string; index: number; id: string } | undefined;

          if (op.kind === 'add') {
            expectOk = model.has(op.bucketId) && !modelHas(op.id);
            result = addItem(c, op.bucketId, op.id, op.value);
            if (expectOk) {
              model.get(op.bucketId)?.push(op.id);
              added.push(op.id);
            }
          } else if (op.kind === 'remove') {
            expectOk = modelHas(op.id);
            result = removeItem(c, op.id);
            if (expectOk) {
              for (const [k, l] of model) model.set(k, l.filter((x) => x !== op.id));
              removed.push(op.id);
            }
          } else {
            const destWithout = (model.get(op.toBucketId) ?? []).filter((x) => x !== op.id);
            expectOk =
              modelHas(op.id) &&
              model.has(op.toBucketId) &&
              op.toIndex >= 0 &&
              op.toIndex <= destWithout.length;
            result = moveItem(c, op.id, op.toBucketId, op.toIndex);
            if (expectOk) {
              for (const [k, l] of model) model.set(k, l.filter((x) => x !== op.id));
              const dest = (model.get(op.toBucketId) ?? []).slice();
              dest.splice(op.toIndex, 0, op.id);
              model.set(op.toBucketId, dest);
              landing = { bucketId: op.toBucketId, index: op.toIndex, id: op.id };
            }
          }

          // The input is never mutated.
          expect(c).toEqual(before);
          expect(result.ok).toBe(expectOk);

          if (result.ok) {
            c = result.value;
            if (landing !== undefined) {
              const bucket = c.buckets.find((b) => b.id === landing?.bucketId);
              expect(bucket?.itemIds[landing.index]).toBe(landing.id);
            }
          } else {
            // Error: the prior collection is still deeply equal to its earlier value.
            expect(c).toEqual(before);
          }

          // Bucket contents match the reference model, in order.
          for (const b of c.buckets) expect(b.itemIds).toEqual(model.get(b.id));
        }

        // Id multiset equals added minus removed.
        const expected = [...added];
        for (const id of removed) expected.splice(expected.indexOf(id), 1);
        const allIds = c.buckets.flatMap((b) => b.itemIds);
        expect([...allIds].sort()).toEqual([...expected].sort());

        // Every id appears exactly once across buckets and in the items map.
        expect(new Set(allIds).size).toBe(allIds.length);
        expect(Object.keys(c.items).sort()).toEqual([...allIds].sort());
      }),
      { numRuns: 200 },
    );
  });
});
