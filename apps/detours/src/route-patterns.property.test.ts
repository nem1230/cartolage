import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { resolveThemeTokens, sanitizeMapOverlay } from '@cartolage/skeleton';
import type { Collection, LngLat, ShellTheme } from '@cartolage/skeleton';
import type { PlaceItem } from './adapters/place-item';
import { IMAGE_DAYS, routePatternImageId, routePatternImagePrefix, routePatternImages, stopPinImageId } from './map-images';
import { ROUTE_LINE_LAYER_ID, ROUTE_LINES_SOURCE_ID, ROUTE_PATTERN_LAYER_ID, buildMapOverlay } from './map-overlay';
import type { RouteLineCollection } from './map-overlay';
import { DAY_BUCKETS, addStop, createItinerary } from './scheduler/itinerary-state';
import { THEME_BY_MODE } from './theme-override';

const THEMES: ShellTheme[] = ['light', 'night'];
const themeArb = fc.constantFrom<ShellTheme>(...THEMES);

const lngLatArb: fc.Arbitrary<LngLat> = fc.tuple(
  fc.double({ min: -180, max: 180, noNaN: true, noDefaultInfinity: true }),
  fc.double({ min: -90, max: 90, noNaN: true, noDefaultInfinity: true }),
);

/** Stops per day for 1 to 3 days (0 to 6 stops each). */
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

const dayColorOf = (theme: ShellTheme, day: number): string =>
  (resolveThemeTokens(theme, { themeByMode: THEME_BY_MODE }).categorical[day - 1] as string).toLowerCase();

/**
 * Evaluates the Route_Line `line-pattern` expression by hand for a feature day:
 * `['image', ['concat', prefix, ['to-string', ['get', 'day']]]]`. Throws on any other shape.
 */
function evalPatternExpression(expr: unknown, props: Record<string, unknown>): string {
  const bad = (): never => {
    throw new Error(`unexpected line-pattern expression: ${JSON.stringify(expr)}`);
  };
  if (!Array.isArray(expr) || expr[0] !== 'image' || expr.length !== 2) return bad();
  const concat: unknown = expr[1];
  if (!Array.isArray(concat) || concat[0] !== 'concat' || concat.length !== 3) return bad();
  const prefix: unknown = concat[1];
  const toString: unknown = concat[2];
  if (typeof prefix !== 'string') return bad();
  if (!Array.isArray(toString) || toString[0] !== 'to-string' || toString.length !== 2) return bad();
  const get: unknown = toString[1];
  if (!Array.isArray(get) || get[0] !== 'get' || typeof get[1] !== 'string') return bad();
  return prefix + String(props[get[1]]);
}

describe('route pattern images', () => {
  // Feature: ui-polish, Property 19: Exactly one route pattern image per Day_Color per Theme
  it('Feature: ui-polish, Property 19: Exactly one route pattern image per Day_Color per Theme (images)', () => {
    /**
     * **Validates: Requirements 26.5**
     */
    fc.assert(
      fc.property(themeArb, (theme) => {
        const images = routePatternImages(theme);
        const other: ShellTheme = theme === 'light' ? 'night' : 'light';

        // Exactly 3, one per Day_Color (days 1 to 3), with the documented ids.
        expect(images).toHaveLength(3);
        expect(IMAGE_DAYS).toEqual([1, 2, 3]);
        expect(images.map((i) => i.id)).toEqual(IMAGE_DAYS.map((day) => routePatternImageId(theme, day)));
        expect(new Set(images.map((i) => i.id)).size).toBe(3);

        // Six in total across Themes; none shared between Themes.
        const all = [...routePatternImages('light'), ...routePatternImages('night')];
        expect(all).toHaveLength(6);
        expect(new Set(all.map((i) => i.id)).size).toBe(6);
        const otherIds = new Set(routePatternImages(other).map((i) => i.id));
        for (const image of images) expect(otherIds.has(image.id)).toBe(false);

        // Each SVG bakes its own day's color and no other Day_Color.
        images.forEach((image, i) => {
          const svg = image.svg.toLowerCase();
          expect(svg).toContain(dayColorOf(theme, i + 1));
          for (const day of IMAGE_DAYS) {
            if (day === i + 1) continue;
            expect(svg).not.toContain(dayColorOf(theme, day));
          }
        });
      }),
      { numRuns: 100 },
    );
  });

  it('Feature: ui-polish, Property 19: Exactly one route pattern image per Day_Color per Theme (overlay)', () => {
    /**
     * **Validates: Requirements 26.5**
     */
    fc.assert(
      fc.property(themeArb, planArb, (theme, plan) => {
        const spec = buildMapOverlay(build(plan), theme);

        // The overlay registers exactly those 3 route images (plus 3 pin images), no duplicates.
        const images = spec.images ?? [];
        const routeIds = routePatternImages(theme).map((i) => i.id);
        const pinIds = IMAGE_DAYS.map((day) => stopPinImageId(theme, day));
        expect(images).toHaveLength(6);
        expect(new Set(images.map((i) => i.id)).size).toBe(6);
        const registered = new Set(images.map((i) => i.id));
        const registeredRoutes = images.filter((i) => i.id.startsWith(routePatternImagePrefix(theme))).map((i) => i.id);
        expect(registeredRoutes).toEqual(routeIds);
        for (const id of pinIds) expect(registered.has(id)).toBe(true);

        // The pattern layer's expression maps every Route_Line feature's day to a registered id.
        const patternLayer = spec.layers.find((l) => l.id === ROUTE_PATTERN_LAYER_ID);
        expect(patternLayer).toBeDefined();
        const paint = (patternLayer as unknown as { paint: Record<string, unknown> }).paint;
        const expr = paint['line-pattern'];
        const lines = spec.sources[ROUTE_LINES_SOURCE_ID] as RouteLineCollection;
        for (const feature of lines.features) {
          const id = evalPatternExpression(expr, feature.properties as unknown as Record<string, unknown>);
          expect(registered.has(id)).toBe(true);
          expect(id).toBe(routePatternImageId(theme, feature.properties.day));
        }
        // Every possible day (1 to 3) resolves to a registered route image, even with no line for it.
        for (const day of IMAGE_DAYS) {
          expect(routeIds).toContain(evalPatternExpression(expr, { day }));
        }

        // The solid Day_Color line is below the pattern layer (the fallback).
        const order = spec.layers.map((l) => l.id);
        const solid = order.indexOf(ROUTE_LINE_LAYER_ID);
        expect(solid).toBeGreaterThanOrEqual(0);
        expect(solid).toBeLessThan(order.indexOf(ROUTE_PATTERN_LAYER_ID));

        // Sanitizing the overlay keeps every image.
        const clean = sanitizeMapOverlay(spec);
        expect(clean.images?.map((i) => i.id)).toEqual(images.map((i) => i.id));
        expect(clean.layers.map((l) => l.id)).toEqual(order);
      }),
      { numRuns: 100 },
    );
  });

  it('is deterministic: the same Theme gives the same images', () => {
    for (const theme of THEMES) {
      expect(routePatternImages(theme)).toEqual(routePatternImages(theme));
    }
  });
});
