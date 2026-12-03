import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import type { LngLat } from '@cartolage/skeleton';
import type { Category } from '../adapters/place-item';
import { DAY_WINDOW, VISIT_DURATION_MIN, computeStopTimes } from './schedule';
import type { ScheduleInput } from './schedule';

// Feature: detours, Property 3: Scheduled stops within a day never overlap (RP-D3)
describe('Property 3: scheduled stops within a day never overlap', () => {
  const category = fc.constantFrom<Category>('food', 'attractions');
  // Full valid range, with polar and antimeridian values mixed in.
  const lng = fc.oneof(fc.double({ min: -180, max: 180, noNaN: true }), fc.constantFrom(-180, 180, 0));
  const lat = fc.oneof(fc.double({ min: -90, max: 90, noNaN: true }), fc.constantFrom(-90, 90, 0));
  const lngLat: fc.Arbitrary<LngLat> = fc.tuple(lng, lat);
  const stop: fc.Arbitrary<ScheduleInput> = fc.record({ category, lngLat });
  const stops = fc.array(stop, { minLength: 0, maxLength: 20 });

  /** **Validates: Requirements 12.7, 12.1, 12.2, 12.4, 12.5, 12.6** */
  it('orders stops without overlap, with fixed durations, start floor, conflict flag, and determinism', () => {
    fc.assert(
      fc.property(stops, (input) => {
        const out = computeStopTimes(input);
        expect(out).toHaveLength(input.length);
        out.forEach((s, i) => {
          const dur = VISIT_DURATION_MIN[input[i]!.category];
          expect(s.endMin - s.startMin).toBe(dur);
          expect(s.startMin).toBeGreaterThanOrEqual(DAY_WINDOW.startMin);
          expect(s.conflict).toBe(s.endMin > DAY_WINDOW.endMin);
          if (i > 0) expect(s.startMin).toBeGreaterThanOrEqual(out[i - 1]!.endMin);
        });
        expect(computeStopTimes(input)).toEqual(out);
      }),
      { numRuns: 200 },
    );
  });
});
