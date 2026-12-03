import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { distanceBetween, resolveThemeTokens } from '@cartolage/skeleton';
import type { Collection, LngLat, ShellTheme } from '@cartolage/skeleton';
import type { PlaceItem } from './adapters/place-item';
import { buildRouteLines, buildStopPins, routeMiles } from './map-overlay';
import { DAY_BUCKETS, addStop, createItinerary } from './scheduler/itinerary-state';
import { THEME_BY_MODE } from './theme-override';

const THEMES: ShellTheme[] = ['light', 'night'];

/** Valid `[lng, lat]`, with extra weight on the antimeridian, the poles, and the origin. */
const lngArb = fc.oneof(
  fc.double({ min: -180, max: 180, noNaN: true, noDefaultInfinity: true }),
  fc.constantFrom(-180, 180, 0, -179.999999, 179.999999),
);
const latArb = fc.oneof(
  fc.double({ min: -90, max: 90, noNaN: true, noDefaultInfinity: true }),
  fc.constantFrom(-90, 90, 0, -89.999999, 89.999999),
);
const lngLatArb: fc.Arbitrary<LngLat> = fc.tuple(lngArb, latArb);

/** Stops per day for 1 to 3 days. Days beyond the chosen count stay empty. */
const planArb: fc.Arbitrary<LngLat[][]> = fc
  .integer({ min: 1, max: 3 })
  .chain((days) => fc.array(fc.array(lngLatArb, { maxLength: 6 }), { minLength: days, maxLength: days }));

function place(id: string, lngLat: LngLat): PlaceItem {
  return {
    id,
    name: `Place ${id}`,
    category: 'attractions',
    lngLat,
    rating: 4,
    numReviews: 10,
    reviewDates: null,
    distanceMi: 0,
    bayesianRating: 4,
    recencyValue: null,
    demoData: true,
  };
}

function build(plan: LngLat[][]): Collection<PlaceItem> {
  let c = createItinerary();
  let n = 0;
  plan.forEach((stops, dayIndex) => {
    for (const lngLat of stops) {
      n += 1;
      const r = addStop(c, (DAY_BUCKETS[dayIndex] as { id: string }).id, place(`p${n}`, lngLat));
      if (!r.ok) throw new Error(`addStop failed: ${JSON.stringify(r.error)}`);
      c = r.value;
    }
  });
  return c;
}

describe('map overlay route vertices', () => {
  // Feature: ui-polish, Property 15: Route_Line vertices equal stop coordinates in order
  it.each(THEMES)(
    'Feature: ui-polish, Property 15: Route_Line vertices equal stop coordinates in order (%s Theme)',
    (theme) => {
      const tokens = resolveThemeTokens(theme, { themeByMode: THEME_BY_MODE });
      /**
       * **Validates: Requirements 18.5**
       */
      fc.assert(
        fc.property(planArb, (plan) => {
          const c = build(plan);
          const lines = buildRouteLines(c, tokens).features;
          const pins = buildStopPins(c, tokens).features;

          // A line exists exactly for each day with 2+ stops, in day order.
          const expectedDays = plan.flatMap((stops, i) => (stops.length >= 2 ? [i + 1] : []));
          expect(lines.map((l) => l.properties.day)).toEqual(expectedDays);

          for (const line of lines) {
            const stops = plan[line.properties.day - 1] as LngLat[];
            // Vertices equal that day's stops in order: none invented, dropped, reordered, or leaked.
            expect(line.geometry.coordinates).toEqual(stops);
            expect(line.geometry.coordinates).toHaveLength(stops.length);
            // Miles are the haversine sum of consecutive legs.
            let sum = 0;
            for (let i = 1; i < stops.length; i += 1) {
              sum += distanceBetween(stops[i - 1] as LngLat, stops[i] as LngLat, 'mi');
            }
            expect(Number.isFinite(line.properties.miles)).toBe(true);
            expect(line.properties.miles).toBeGreaterThanOrEqual(0);
            expect(line.properties.miles).toBeCloseTo(sum, 6);
            expect(line.properties.miles).toBeCloseTo(routeMiles(stops), 9);
            expect(line.properties.label).toBe(`${line.properties.miles.toFixed(1)} mi`);
          }

          // One pin per stop; per day, numbers are 1..k and coordinates follow the stops in order.
          expect(pins).toHaveLength(plan.reduce((total, stops) => total + stops.length, 0));
          plan.forEach((stops, dayIndex) => {
            const dayPins = pins.filter((p) => p.properties.day === dayIndex + 1);
            expect(dayPins.map((p) => p.properties.n)).toEqual(stops.map((_, i) => i + 1));
            expect(dayPins.map((p) => p.geometry.coordinates)).toEqual(stops);
          });
        }),
        { numRuns: 200 },
      );
    },
  );
});
