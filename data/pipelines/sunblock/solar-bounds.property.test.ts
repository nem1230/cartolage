// Property test RP-SB1 for build.mjs computeSolarOpportunity.
import { describe, it } from 'vitest';
import fc from 'fast-check';
// @ts-expect-error build.mjs is plain ESM JavaScript outside every tsconfig.
import { computeSolarOpportunity } from './build.mjs';

describe('RP-SB1: solar opportunity bounds', () => {
  /**
   * Property 1: Solar opportunity stays between 0 and 100 inclusive, and is null for null inputs (RP-SB1)
   * **Validates: Requirements 3.5, 3.8**
   */
  it('stays within [0, 100] for sfrSharePct in [0,100], canopyFraction in [0,1], shade factor 0.5', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 100, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (sfrSharePct: number, canopyFraction: number) => {
          const result: number = computeSolarOpportunity({
            sfrSharePct,
            canopyFraction,
            canopyShadeFactor: 0.5,
          });
          return Number.isFinite(result) && result >= 0 && result <= 100;
        },
      ),
      { numRuns: 200 },
    );
  });

  it('is null when sfrSharePct or canopyFraction (or both) is null', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 100, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.constantFrom('sfr', 'canopy', 'both'),
        (sfr: number, canopy: number, which: 'sfr' | 'canopy' | 'both') => {
          const result: number | null = computeSolarOpportunity({
            sfrSharePct: which === 'canopy' ? sfr : null,
            canopyFraction: which === 'sfr' ? canopy : null,
            canopyShadeFactor: 0.5,
          });
          return result === null;
        },
      ),
      { numRuns: 200 },
    );
  });
});
