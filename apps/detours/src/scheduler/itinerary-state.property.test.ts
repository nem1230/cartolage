import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import type { Collection } from '@cartolage/skeleton';
import type { Category, PlaceItem } from '../adapters/place-item';
import { DAY_BUCKETS, addStop, collapseToDays, createItinerary, moveStop, removeStop } from './itinerary-state';

type Op =
  | { kind: 'add'; bucketId: string; place: PlaceItem }
  | { kind: 'remove'; id: string }
  | { kind: 'move'; id: string; bucketId: string; index: number }
  | { kind: 'collapse'; days: 1 | 2 | 3 };

const ID_POOL = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
// 'day-9' is an unknown bucket; it must be rejected without changing anything.
const BUCKET_POOL = [...DAY_BUCKETS.map((b) => b.id), 'day-9'];

const place = (id: string, category: Category): PlaceItem => ({
  id,
  name: `Place ${id}`,
  category,
  lngLat: [-112.074, 33.4484],
  rating: 4,
  numReviews: 10,
  reviewDates: [],
  distanceMi: 0,
  bayesianRating: 4,
  recencyValue: null,
  demoData: true,
});

const idArb = fc.constantFrom(...ID_POOL);
const bucketArb = fc.constantFrom(...BUCKET_POOL);
const opArb: fc.Arbitrary<Op> = fc.oneof(
  fc.record({
    kind: fc.constant('add' as const),
    bucketId: bucketArb,
    place: fc.tuple(idArb, fc.constantFrom<Category>('food', 'attractions')).map(([id, cat]) => place(id, cat)),
  }),
  fc.record({ kind: fc.constant('remove' as const), id: idArb }),
  fc.record({
    kind: fc.constant('move' as const),
    id: idArb,
    bucketId: bucketArb,
    index: fc.integer({ min: -2, max: 7 }),
  }),
  fc.record({ kind: fc.constant('collapse' as const), days: fc.constantFrom<1 | 2 | 3>(1, 2, 3) }),
);

const allIds = (c: Collection<PlaceItem>): string[] => c.buckets.flatMap((b) => b.itemIds).sort();

// Feature: detours, Property 2: Itinerary operations preserve the Place-id multiset (RP-D2)
describe('Property 2: itinerary operations preserve the Place-id multiset', () => {
  /** **Validates: Requirements 11.7, 11.6, 9.2** */
  it('never loses or duplicates a place, and failed operations change nothing', () => {
    fc.assert(
      fc.property(fc.array(opArb, { maxLength: 40 }), (ops) => {
        let c = createItinerary();
        const model = new Set<string>();

        for (const op of ops) {
          const before = structuredClone(c);

          if (op.kind === 'collapse') {
            c = collapseToDays(c, op.days);
            c.buckets.slice(op.days).forEach((b) => expect(b.itemIds).toEqual([]));
          } else {
            const knownBucket =
              op.kind === 'remove' || DAY_BUCKETS.some((b) => b.id === op.bucketId);
            const result =
              op.kind === 'add'
                ? addStop(c, op.bucketId, op.place)
                : op.kind === 'remove'
                  ? removeStop(c, op.id)
                  : moveStop(c, op.id, op.bucketId, op.index);

            // Operations that must fail by the model, independent of the implementation.
            const mustFail =
              op.kind === 'add'
                ? !knownBucket || model.has(op.place.id)
                : op.kind === 'remove'
                  ? !model.has(op.id)
                  : !model.has(op.id) || !knownBucket;
            if (mustFail) expect(result.ok).toBe(false);

            if (result.ok) {
              c = result.value;
              if (op.kind === 'add') model.add(op.place.id);
              if (op.kind === 'remove') model.delete(op.id);
            } else {
              expect(c).toEqual(before);
            }
          }

          const ids = allIds(c);
          expect(new Set(ids).size).toBe(ids.length);
          expect(ids).toEqual([...model].sort());
          expect(Object.keys(c.items).sort()).toEqual(ids);
        }
      }),
      { numRuns: 200 },
    );
  });
});
