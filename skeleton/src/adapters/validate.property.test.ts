import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { validateFeatureCollection } from './validate';
import { AdapterValidationError } from './errors';
import { arbFeatureCollection, withDefectiveFeature } from '../testing/adapters';

// Feature: skeleton-core, Property 5: Validator accepts valid collections and pinpoints defects
describe('validateFeatureCollection (property)', () => {
  /** **Validates: Requirements 2.3** */
  it('accepts valid collections unchanged', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 12 }), arbFeatureCollection(), (id, fcol) => {
        expect(validateFeatureCollection(id, fcol)).toBe(fcol);
      }),
      { numRuns: 100 },
    );
  });

  /** **Validates: Requirements 2.4** */
  it('throws AdapterValidationError with the defective feature index and adapter id', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 12 }),
        arbFeatureCollection(),
        fc.integer({ min: -1000, max: 1000 }),
        fc.constantFrom('null-geometry' as const, 'out-of-range' as const),
        (id, fcol, index, kind) => {
          fc.pre(fcol.features.length > 0);
          const n = fcol.features.length;
          const wrapped = ((index % n) + n) % n;
          const bad = withDefectiveFeature(fcol, index, kind);
          let caught: unknown;
          try {
            validateFeatureCollection(id, bad);
          } catch (e) {
            caught = e;
          }
          expect(caught).toBeInstanceOf(AdapterValidationError);
          const err = caught as AdapterValidationError;
          expect(err.featureIndex).toBe(wrapped);
          expect(err.adapterId).toBe(id);
        },
      ),
      { numRuns: 100 },
    );
  });
});
