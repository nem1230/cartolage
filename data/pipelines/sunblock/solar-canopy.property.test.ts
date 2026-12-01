// Property RP-SB2: solar opportunity is non-increasing in canopy, and is null for null inputs.
import { describe, it } from 'vitest';
import fc from 'fast-check';
// @ts-expect-error build.mjs is plain ESM JavaScript outside every tsconfig.
import * as build from './build.mjs';

const { computeSolarOpportunity } = build as {
  computeSolarOpportunity: (input: {
    sfrSharePct: number | null;
    canopyFraction: number | null;
    canopyShadeFactor: number;
  }) => number | null;
};

const CANOPY_SHADE_FACTOR = 0.5;

describe('RP-SB2: solar opportunity vs canopy', () => {
  it('Property 2: value at higher canopy is <= value at lower canopy', () => {
    // **Validates: Requirements 3.6, 3.8**
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 100, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (sfrSharePct, c1, c2) => {
          const a = Math.min(c1, c2);
          const b = Math.max(c1, c2);
          const atA = computeSolarOpportunity({
            sfrSharePct,
            canopyFraction: a,
            canopyShadeFactor: CANOPY_SHADE_FACTOR,
          }) as number;
          const atB = computeSolarOpportunity({
            sfrSharePct,
            canopyFraction: b,
            canopyShadeFactor: CANOPY_SHADE_FACTOR,
          }) as number;
          return atB <= atA;
        },
      ),
      { numRuns: 200 },
    );
  });

  it('Property 2: is null at both canopy fractions when sfrSharePct is null', () => {
    // **Validates: Requirements 3.6, 3.8**
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (c1, c2) => {
          const a = Math.min(c1, c2);
          const b = Math.max(c1, c2);
          return (
            computeSolarOpportunity({ sfrSharePct: null, canopyFraction: a, canopyShadeFactor: CANOPY_SHADE_FACTOR }) === null &&
            computeSolarOpportunity({ sfrSharePct: null, canopyFraction: b, canopyShadeFactor: CANOPY_SHADE_FACTOR }) === null
          );
        },
      ),
      { numRuns: 200 },
    );
  });

  it('Property 2: is null when the canopy fraction is null', () => {
    // **Validates: Requirements 3.6, 3.8**
    fc.assert(
      fc.property(fc.double({ min: 0, max: 100, noNaN: true }), (sfrSharePct) => {
        return (
          computeSolarOpportunity({ sfrSharePct, canopyFraction: null, canopyShadeFactor: CANOPY_SHADE_FACTOR }) === null
        );
      }),
      { numRuns: 200 },
    );
  });
});
