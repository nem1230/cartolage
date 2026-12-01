import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import type { Collection, LngLat } from '@cartolage/skeleton';
import type { PlaceItem } from '../adapters/place-item';
import { buildExportFile } from './export';
import { addStop, createItinerary, moveStop } from './itinerary-state';

interface ParsedExport {
  buckets: { id: string; items: { id: string }[] }[];
}

const ID_POOL = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const DAY_IDS = ['day-1', 'day-2', 'day-3'];

const place = (id: string, lngLat: LngLat, category: 'food' | 'attractions'): PlaceItem => ({
  id,
  name: `Invented Spot ${id}`,
  category,
  lngLat,
  rating: 3.5,
  numReviews: 10,
  reviewDates: ['2026-01-15'],
  distanceMi: 1,
  bayesianRating: 3.5,
  recencyValue: 0.5,
  demoData: true,
});

type Op =
  | { kind: 'add'; id: string; day: string; lng: number; lat: number; category: 'food' | 'attractions' }
  | { kind: 'move'; id: string; day: string; index: number };

const arbOp: fc.Arbitrary<Op> = fc.oneof(
  fc.record({
    kind: fc.constant('add' as const),
    id: fc.constantFrom(...ID_POOL),
    day: fc.constantFrom(...DAY_IDS),
    lng: fc.double({ min: -112.5, max: -111.5, noNaN: true }),
    lat: fc.double({ min: 33, max: 34, noNaN: true }),
    category: fc.constantFrom('food' as const, 'attractions' as const),
  }),
  fc.record({
    kind: fc.constant('move' as const),
    id: fc.constantFrom(...ID_POOL),
    day: fc.constantFrom(...DAY_IDS),
    index: fc.integer({ min: 0, max: 6 }),
  }),
);

function apply(ops: Op[]): Collection<PlaceItem> {
  let c = createItinerary();
  for (const op of ops) {
    const r =
      op.kind === 'add'
        ? addStop(c, op.day, place(op.id, [op.lng, op.lat], op.category))
        : moveStop(c, op.id, op.day, op.index);
    if (r.ok) c = r.value;
  }
  return c;
}

describe('export round trip', () => {
  it('parsing the export reproduces the itinerary day-by-day order', () => {
    fc.assert(
      fc.property(
        fc.array(arbOp, { maxLength: 30 }),
        fc.constantFrom(1 as const, 2 as const, 3 as const),
        fc.constantFrom('demo' as const, 'live' as const),
        (ops, days, mode) => {
          const c = apply(ops);
          const parsed = JSON.parse(buildExportFile(c, days, mode, [])) as ParsedExport;
          const expected = c.buckets.slice(0, days).map((b) => ({ id: b.id, ids: [...b.itemIds] }));
          const actual = parsed.buckets.map((b) => ({ id: b.id, ids: b.items.map((s) => s.id) }));
          expect(actual).toEqual(expected);
        },
      ),
      { numRuns: 200 },
    );
  });
});
