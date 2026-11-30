import fc from 'fast-check';
import { describe, it } from 'vitest';
import { arbPointFeatures, arbRadiusQuery } from '../testing/area';
import { distanceBetween } from './distance';
import { filterByRadius } from './filters';
import type { LngLat } from './types';

const TOLERANCE = 1e-6;

describe('filterByRadius properties', () => {
  // Feature: skeleton-core, Property 1: Radius filter correctness (RP1)
  // **Validates: Requirements 1.3, 1.4**
  it('includes exactly the features within the radius (within tolerance)', () => {
    fc.assert(
      fc.property(arbRadiusQuery, arbPointFeatures, (query, features) => {
        const { center, radius, unit } = query;
        const result = filterByRadius(features, center, radius, unit);
        const included = new Set(result);

        for (const f of result) {
          const d = distanceBetween(center, f.geometry.coordinates as LngLat, unit);
          if (!(d <= radius + TOLERANCE)) return false;
        }
        for (const f of features) {
          const d = distanceBetween(center, f.geometry.coordinates as LngLat, unit);
          if (included.has(f)) continue;
          if (!(d > radius - TOLERANCE)) return false;
          if (d <= radius) return false;
        }
        return true;
      }),
      { numRuns: 200 },
    );
  });
});
