import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import type { Collection } from '@cartolage/skeleton';
import type { PlaceItem } from '../adapters/place-item';
import { DAY_BUCKETS, addStop, collapseToDays, createItinerary, pruneOutOfRadius } from './itinerary-state';

const ID_POOL = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'];

const place = (id: string): PlaceItem => ({
  id,
  name: `Place ${id}`,
  category: 'food',
  lngLat: [-112.074, 33.4484],
  rating: 4,
  numReviews: 10,
  reviewDates: [],
  distanceMi: 0,
  bayesianRating: 4,
  recencyValue: null,
  demoData: true,
});

/** A three-day itinerary where each distinct id sits in an arbitrary day, in arbitrary order. */
const itineraryArb: fc.Arbitrary<Collection<PlaceItem>> = fc
  .tuple(
    fc.shuffledSubarray(ID_POOL),
    fc.array(fc.integer({ min: 0, max: 2 }), { minLength: ID_POOL.length, maxLength: ID_POOL.length }),
  )
  .map(([chosen, dayIdx]) => {
    let c = createItinerary();
    chosen.forEach((id, i) => {
      const r = addStop(c, DAY_BUCKETS[dayIdx[i] ?? 0]!.id, place(id));
      if (r.ok) c = r.value;
    });
    return c;
  });

const idsOf = (c: Collection<PlaceItem>): string[] => c.buckets.flatMap((b) => b.itemIds);

// Feature: detours, itinerary pruning and collapsing
describe('pruneOutOfRadius', () => {
  /** **Validates: Requirements 7.3** */
  it('removes exactly the stops not in the in-radius set and counts them', () => {
    fc.assert(
      fc.property(itineraryArb, fc.subarray(ID_POOL), (c, inRadius) => {
        const set = new Set(inRadius);
        const before = idsOf(c);
        const { collection, removedCount } = pruneOutOfRadius(c, set);

        const expectedKept = before.filter((id) => set.has(id));
        expect(idsOf(collection).sort()).toEqual([...expectedKept].sort());
        expect(removedCount).toBe(before.length - expectedKept.length);
        expect(Object.keys(collection.items).sort()).toEqual([...expectedKept].sort());
        // Surviving stops keep their day and relative order.
        collection.buckets.forEach((b, i) => {
          expect(b.itemIds).toEqual(c.buckets[i]!.itemIds.filter((id) => set.has(id)));
        });
      }),
      { numRuns: 200 },
    );
  });
});

describe('collapseToDays', () => {
  /** **Validates: Requirements 9.2** */
  it('moves stops from hidden days to the end of the last visible day, preserving order', () => {
    fc.assert(
      fc.property(itineraryArb, fc.constantFrom<1 | 2 | 3>(1, 2, 3), (c, days) => {
        const out = collapseToDays(c, days);
        const overflow = c.buckets.slice(days).flatMap((b) => b.itemIds);

        out.buckets.forEach((b, i) => {
          if (i < days - 1) expect(b.itemIds).toEqual(c.buckets[i]!.itemIds);
          else if (i === days - 1) expect(b.itemIds).toEqual([...c.buckets[i]!.itemIds, ...overflow]);
          else expect(b.itemIds).toEqual([]);
        });
        expect(idsOf(out).sort()).toEqual(idsOf(c).sort());
      }),
      { numRuns: 200 },
    );
  });
});
