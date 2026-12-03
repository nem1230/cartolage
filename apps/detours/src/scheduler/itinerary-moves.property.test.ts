import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import type { Collection } from '@cartolage/skeleton';
import type { PlaceItem } from '../adapters/place-item';
import {
  DAY_BUCKETS,
  addStop,
  createItinerary,
  locateStop,
  moveStop,
  moveStopBy,
  moveStopToDay,
} from './itinerary-state';

// The skeleton's ui-polish generators are not reachable from apps (only `@cartolage/skeleton` and the
// contrast-matrix subpath are exported), so the plan and operation arbitraries are defined here.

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

/** 1 to 3 days of stops; ids unique across the plan; days may be empty but the plan has a stop. */
const planArb: fc.Arbitrary<string[][]> = fc
  .integer({ min: 1, max: 3 })
  .chain((days) =>
    fc
      .array(fc.integer({ min: 0, max: 6 }), { minLength: days, maxLength: days })
      .filter((sizes) => sizes.some((n) => n > 0))
      .map((sizes) => {
        let next = 0;
        return sizes.map((size) => Array.from({ length: size }, () => `stop-${next++}`));
      }),
  );

type Op =
  | { kind: 'reorder'; day: number; from: number; to: number }
  | { kind: 'step'; day: number; index: number; direction: -1 | 1 }
  | { kind: 'moveToDay'; day: number; index: number; toDay: number }
  | { kind: 'dragToDay'; day: number; index: number; toDay: number; toIndex: number }
  | { kind: 'invalid'; variant: 'index' | 'unknown-stop' | 'unknown-day'; day: number; index: number };

/** Raw indexes; applied modulo the live sizes so one op list works on any plan. */
const opsArb: fc.Arbitrary<Op[]> = fc.array(
  fc.oneof(
    fc.record({
      kind: fc.constant('reorder' as const),
      day: fc.nat({ max: 5 }),
      from: fc.nat({ max: 20 }),
      to: fc.nat({ max: 20 }),
    }),
    fc.record({
      kind: fc.constant('step' as const),
      day: fc.nat({ max: 5 }),
      index: fc.nat({ max: 20 }),
      direction: fc.constantFrom<-1 | 1>(-1, 1),
    }),
    fc.record({
      kind: fc.constant('moveToDay' as const),
      day: fc.nat({ max: 5 }),
      index: fc.nat({ max: 20 }),
      toDay: fc.nat({ max: 5 }),
    }),
    fc.record({
      kind: fc.constant('dragToDay' as const),
      day: fc.nat({ max: 5 }),
      index: fc.nat({ max: 20 }),
      toDay: fc.nat({ max: 5 }),
      toIndex: fc.nat({ max: 20 }),
    }),
    fc.record({
      kind: fc.constant('invalid' as const),
      variant: fc.constantFrom('index' as const, 'unknown-stop' as const, 'unknown-day' as const),
      day: fc.nat({ max: 5 }),
      index: fc.nat({ max: 20 }),
    }),
  ),
  { maxLength: 15 },
);

function build(plan: string[][]): Collection<PlaceItem> {
  let c = createItinerary();
  plan.forEach((ids, d) => {
    for (const id of ids) {
      const r = addStop(c, DAY_BUCKETS[d]!.id, place(id));
      if (!r.ok) throw new Error(`fixture add failed: ${id}`);
      c = r.value;
    }
  });
  return c;
}

const dayId = (d: number): string => DAY_BUCKETS[d]!.id;
const state = (c: Collection<PlaceItem>): string[][] => c.buckets.map((b) => [...b.itemIds]);
const pad = (plan: string[][]): string[][] => DAY_BUCKETS.map((_, d) => [...(plan[d] ?? [])]);

/** Reference model of "remove, then insert at `to` of the remaining day". */
function modelMove(plan: string[][], id: string, toDay: number, to: number): string[][] {
  const next = plan.map((day) => day.filter((x) => x !== id));
  next[toDay]!.splice(to, 0, id);
  return next;
}

// Feature: ui-polish, Property 14: Itinerary moves preserve the stop multiset
describe('Property 14: itinerary moves preserve the stop multiset', () => {
  /** **Validates: Requirements 18.6, 19.7** */
  it('keeps every stop exactly once, matches the drag-based move, and leaves the plan unchanged on failure', () => {
    fc.assert(
      fc.property(planArb, opsArb, (plan, ops) => {
        const dayCount = plan.length;
        const allIds = plan.flat().sort();
        let c = build(plan);
        let model = pad(plan);

        for (const op of ops) {
          const before = structuredClone(c);
          const day = op.day % dayCount;
          const stops = model[day]!;
          const hasStop = stops.length > 0;
          const id = hasStop ? stops[op.kind === 'reorder' ? op.from % stops.length : op.index % stops.length]! : null;

          if (op.kind === 'invalid') {
            const results =
              op.variant === 'unknown-stop'
                ? [moveStopBy(c, 'no-such-stop', 1), moveStopToDay(c, 'no-such-stop', dayId(0)), moveStop(c, 'no-such-stop', dayId(0), 0)]
                : id === null
                  ? []
                  : op.variant === 'unknown-day'
                    ? [moveStopToDay(c, id, 'day-9'), moveStop(c, id, 'day-9', 0)]
                    : [
                        // One past the end of the destination (after removal) is out of range.
                        moveStop(c, id, dayId(day), stops.length),
                        moveStop(c, id, dayId(day), -1 - op.index),
                      ];
            for (const r of results) expect(r.ok).toBe(false);
            expect(c).toEqual(before);
          } else if (id !== null) {
            const at = locateStop(c, id);
            expect(at).toEqual({ bucketId: dayId(day), index: stops.indexOf(id) });

            if (op.kind === 'reorder') {
              const to = op.to % stops.length;
              const r = moveStop(c, id, dayId(day), to);
              expect(r.ok).toBe(true);
              if (r.ok) c = r.value;
              model = modelMove(model, id, day, to);
            } else if (op.kind === 'step') {
              const index = stops.indexOf(id);
              const target = index + op.direction;
              const r = moveStopBy(c, id, op.direction);
              if (target < 0 || target >= stops.length) {
                expect(r.ok).toBe(false);
                expect(c).toEqual(before);
              } else {
                expect(r.ok).toBe(true);
                // Equals the drag-based reorder to the same final index.
                const drag = moveStop(before, id, dayId(day), target);
                expect(r).toEqual(drag);
                if (r.ok) c = r.value;
                model = modelMove(model, id, day, target);
              }
            } else if (op.kind === 'moveToDay') {
              const toDay = op.toDay % dayCount;
              const r = moveStopToDay(c, id, dayId(toDay));
              expect(r.ok).toBe(true);
              if (toDay === day) {
                if (r.ok) expect(r.value).toBe(c);
              } else {
                const drag = moveStop(before, id, dayId(toDay), model[toDay]!.length);
                expect(r).toEqual(drag);
                if (r.ok) c = r.value;
                model = modelMove(model, id, toDay, model[toDay]!.length);
              }
            } else {
              const toDay = op.toDay % dayCount;
              const destLen = model[toDay]!.filter((x) => x !== id).length;
              const to = op.toIndex % (destLen + 1);
              const r = moveStop(c, id, dayId(toDay), to);
              expect(r.ok).toBe(true);
              if (r.ok) c = r.value;
              model = modelMove(model, id, toDay, to);
            }
          }

          // Order within and across days is exactly the model's; days beyond the plan stay empty.
          expect(state(c)).toEqual(model);
          for (let d = dayCount; d < DAY_BUCKETS.length; d++) expect(c.buckets[d]!.itemIds).toEqual([]);

          // Multiset preserved: no loss, no duplicates, one day per stop, items map in sync.
          const ids = c.buckets.flatMap((b) => b.itemIds);
          expect([...ids].sort()).toEqual(allIds);
          expect(new Set(ids).size).toBe(ids.length);
          expect(Object.keys(c.items).sort()).toEqual(allIds);
        }
      }),
      { numRuns: 200 },
    );
  });
});
