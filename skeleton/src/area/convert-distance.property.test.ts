import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { convertDistance } from './distance';

// Feature: skeleton-core, Property 3: Distance unit round trip
describe('convertDistance round trip', () => {
  it('mi -> km -> mi returns the original within relative error 1e-9', () => {
    // **Validates: Requirements 1.6**
    fc.assert(
      fc.property(fc.double({ min: 1e-6, max: 1e6, noNaN: true }), (distanceMi) => {
        const km = convertDistance(distanceMi, 'mi', 'km');
        const back = convertDistance(km, 'km', 'mi');
        expect(Math.abs(back - distanceMi) / distanceMi).toBeLessThanOrEqual(1e-9);
      }),
      { numRuns: 200 },
    );
  });
});
