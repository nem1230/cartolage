import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Collection, ShellTheme } from '@cartolage/skeleton';
import type { PlaceItem } from './adapters/place-item';
import { ROUTE_LINES_SOURCE_ID, buildMapOverlay } from './map-overlay';
import { PIN_ANIMATION_FRAMES, PIN_RATTLE_MAX_DEG, PIN_SETTLED_FRAME, pinFrameAt, pinKeyframe } from './pin-animation';
import { PIN_ANIMATION_MS, PIN_DROP_MAX_TOTAL_MS, planPinReveal } from './pin-drop';
import { addStop, createItinerary } from './scheduler/itinerary-state';

const themeArb = fc.constantFrom<ShellTheme>('night', 'light');

function place(id: string): PlaceItem {
  return {
    id,
    name: `Place ${id}`,
    category: 'food',
    lngLat: [-112.07, 33.45],
    rating: 4,
    numReviews: 10,
    reviewDates: null,
    distanceMi: 1,
    bayesianRating: 4,
    recencyValue: null,
    demoData: true,
  };
}

describe('per-pin animation properties', () => {
  /** **Validates: Requirements 26.10** */
  it('never rotates a pin more than 10 degrees, in any Theme at any frame', () => {
    fc.assert(
      fc.property(themeArb, fc.double({ min: -5, max: 20, noNaN: true }), (theme, frame) => {
        expect(Math.abs(pinKeyframe(theme, frame).tiltDeg)).toBeLessThanOrEqual(PIN_RATTLE_MAX_DEG);
      }),
      { numRuns: 200 },
    );
  });

  /** **Validates: Requirements 26.10** */
  it('moves frames forward only, and settles exactly one 250 ms animation after the reveal step', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 2000 }),
        fc.integer({ min: 0, max: 3000 }),
        fc.integer({ min: 0, max: 300 }),
        (delayMs, elapsedMs, more) => {
          const now = pinFrameAt(elapsedMs, delayMs);
          expect(pinFrameAt(elapsedMs + more, delayMs)).toBeGreaterThanOrEqual(now);
          expect(now).toBeGreaterThanOrEqual(0);
          expect(now).toBeLessThanOrEqual(PIN_SETTLED_FRAME);
          expect(pinFrameAt(delayMs + PIN_ANIMATION_MS, delayMs)).toBe(PIN_SETTLED_FRAME);
          expect(pinFrameAt(delayMs + PIN_ANIMATION_MS - 1, delayMs)).toBe(PIN_ANIMATION_FRAMES);
        },
      ),
      { numRuns: 200 },
    );
  });

  /** **Validates: Requirements 26.10** */
  it('settles every pin of a plan of up to 3 days within 2,000 ms', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 18 }), (count) => {
        const keys = Array.from({ length: count }, (_, i) => `p${i}`);
        const { reveals } = planPinReveal({ keys, previous: new Map(), nowMs: 0, reducedMotion: false });
        for (const reveal of reveals.values()) {
          expect(pinFrameAt(PIN_DROP_MAX_TOTAL_MS, reveal.revealDelayMs)).toBe(PIN_SETTLED_FRAME);
        }
      }),
      { numRuns: 50 },
    );
  });

  /** **Validates: Requirements 26.10** */
  it('draws a route segment only to pins that have settled', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: PIN_SETTLED_FRAME }), { minLength: 0, maxLength: 6 }), (frames) => {
        let c: Collection<PlaceItem> = createItinerary();
        frames.forEach((_, i) => {
          const r = addStop(c, 'day-1', place(`s${i}`));
          if (r.ok) c = r.value;
        });
        const byId = new Map(frames.map((f, i) => [`s${i}`, f] as const));
        const settled = frames.filter((f) => f === PIN_SETTLED_FRAME).length;
        const lines = buildMapOverlay(c, 'night', undefined, byId).sources[ROUTE_LINES_SOURCE_ID]?.features ?? [];
        if (settled < 2) {
          expect(lines).toHaveLength(0);
        } else {
          expect(lines).toHaveLength(1);
          expect((lines[0]?.geometry as GeoJSON.LineString).coordinates).toHaveLength(settled);
        }
      }),
      { numRuns: 100 },
    );
  });
});
