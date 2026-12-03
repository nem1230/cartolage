// Property test for the Detours demo-data build script's seeded synthetic ratings.
// Invented Overpass elements only; no network, no disk.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
// @ts-expect-error build.mjs is plain ESM JavaScript outside every tsconfig.
import * as build from './build.mjs';

const { MAX_PER_CATEGORY, MAX_REVIEW_DATES, REVIEW_WINDOW_DAYS, TAG_CATEGORIES, buildPlacesFile } =
  build as {
    MAX_PER_CATEGORY: number;
    MAX_REVIEW_DATES: number;
    REVIEW_WINDOW_DAYS: number;
    TAG_CATEGORIES: [string, string, string][];
    buildPlacesFile: (elements: unknown[], now: Date) => {
      featureCollection: {
        features: {
          id: number;
          properties: {
            category: string;
            rating: number;
            num_reviews: number;
            review_dates: string[];
          };
        }[];
      };
    };
  };

const DAY_MS = 86_400_000;
const NUM_RUNS = 200;

const mappedTags = TAG_CATEGORIES.map(([key, value]) => ({ [key]: value }));
const unmappedTags = [{ amenity: 'bench' }, { shop: 'bakery' }, { tourism: 'hotel' }, {}];

const tagsArb = fc
  .tuple(
    fc.oneof(
      { weight: 5, arbitrary: fc.constantFrom(...mappedTags) },
      { weight: 1, arbitrary: fc.constantFrom(...unmappedTags) },
    ),
    fc.oneof(
      { weight: 5, arbitrary: fc.string({ minLength: 1, maxLength: 12 }) },
      { weight: 1, arbitrary: fc.constantFrom('', '   ') },
    ),
    fc.boolean(),
  )
  .map(([tags, name, hasName]) => (hasName ? { ...tags, name } : tags));

const lonArb = fc.oneof(
  { weight: 5, arbitrary: fc.double({ min: -180, max: 180, noNaN: true }) },
  { weight: 1, arbitrary: fc.constantFrom(Number.NaN, 181, -181, Infinity, undefined, '1') },
);
const latArb = fc.oneof(
  { weight: 5, arbitrary: fc.double({ min: -90, max: 90, noNaN: true }) },
  { weight: 1, arbitrary: fc.constantFrom(Number.NaN, 91, -91, -Infinity, undefined, '1') },
);

const elementArb = fc.record({
  type: fc.constant('node'),
  id: fc.oneof(fc.integer({ min: 1, max: 20_000_000_000 }), fc.string({ maxLength: 10 })),
  lon: lonArb,
  lat: latArb,
  tags: tagsArb,
});

const elementsArb = fc.array(elementArb, { maxLength: 400 });

// A list heavy in valid, mapped elements so the 100-per-category cap is actually reached.
const validElementArb = fc.record({
  type: fc.constant('node'),
  id: fc.integer({ min: 1, max: 20_000_000_000 }),
  lon: fc.double({ min: -113, max: -111, noNaN: true }),
  lat: fc.double({ min: 32.5, max: 34.5, noNaN: true }),
  tags: fc.tuple(fc.constantFrom(...mappedTags), fc.string({ minLength: 1 })).map(([t, n]) => ({
    ...t,
    name: `n${n}`,
  })),
});
const bigListArb = fc.array(validElementArb, { minLength: 150, maxLength: 350 });

const nowArb = fc
  .integer({ min: Date.parse('2020-01-01T00:00:00Z'), max: Date.parse('2040-01-01T00:00:00Z') })
  .map((ms) => new Date(ms));

const dayStart = (ms: number): number => Math.floor(ms / DAY_MS) * DAY_MS;

describe('Property: synthetic ratings are deterministic by osm_id and always in range', () => {
  it.each([
    ['mixed valid and invalid elements', elementsArb],
    ['large valid lists (cap reached)', bigListArb],
  ])('holds for %s', (_label, listArb) => {
    // **Validates: Requirements 1.2, 1.3, 1.4**
    fc.assert(
      fc.property(listArb, nowArb, (elements, now) => {
        const first = buildPlacesFile(elements, now);
        const second = buildPlacesFile(elements, now);
        expect(JSON.stringify(first)).toBe(JSON.stringify(second));

        const { features } = first.featureCollection;
        const perCategory: Record<string, number> = {};
        const ids = new Set<number>();
        const windowStart = dayStart(now.getTime() - REVIEW_WINDOW_DAYS * DAY_MS);
        const windowEnd = dayStart(now.getTime());

        for (const feature of features) {
          const { category, rating, num_reviews, review_dates } = feature.properties;
          perCategory[category] = (perCategory[category] ?? 0) + 1;

          expect(Number.isInteger(feature.id) && feature.id > 0).toBe(true);
          ids.add(feature.id);

          expect(rating).toBeGreaterThanOrEqual(1);
          expect(rating).toBeLessThanOrEqual(5);
          expect(Math.abs(rating * 10 - Math.round(rating * 10))).toBeLessThan(1e-9);

          expect(Number.isInteger(num_reviews)).toBe(true);
          expect(num_reviews).toBeGreaterThanOrEqual(0);

          expect(review_dates.length).toBeLessThanOrEqual(MAX_REVIEW_DATES);
          for (const date of review_dates) {
            expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
            const ms = Date.parse(`${date}T00:00:00Z`);
            expect(ms).toBeGreaterThanOrEqual(windowStart);
            expect(ms).toBeLessThanOrEqual(windowEnd);
          }
        }

        for (const count of Object.values(perCategory)) {
          expect(count).toBeLessThanOrEqual(MAX_PER_CATEGORY);
        }
        expect(ids.size).toBe(features.length);
      }),
      { numRuns: NUM_RUNS },
    );
  }, 60_000);

  it('gives the same ratings for the same osm_id regardless of position or neighbours', () => {
    // **Validates: Requirements 1.2, 1.4**
    fc.assert(
      fc.property(
        fc.oneof(fc.integer({ min: 1, max: 20_000_000_000 }), fc.string({ maxLength: 10 })),
        fc.array(validElementArb, { maxLength: 5 }),
        nowArb,
        (osmId, others, now) => {
          const target = {
            type: 'node',
            id: osmId,
            lon: -112.07,
            lat: 33.45,
            tags: { amenity: 'cafe', name: 'Invented Cafe' },
          };
          const alone = buildPlacesFile([target], now).featureCollection.features[0];
          const withOthers = buildPlacesFile([...others, target], now).featureCollection.features;
          const found = withOthers[withOthers.length - 1];
          expect(found.properties).toEqual(alone.properties);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
