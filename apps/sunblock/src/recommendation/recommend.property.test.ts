import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { classifyTract, median, recommendFor } from './recommend';
import type { RecommendationType } from './recommend';

// Feature: sunblock, Property 3: Every complete tract gets exactly one recommendation (RP-SB3)
// **Validates: Requirements 8.1, 8.2, 8.3, 8.4, 8.5**

const TYPES: readonly RecommendationType[] = [
  'Plant trees',
  'Rooftop solar',
  'Both',
  'Built shade',
  'Protect canopy',
];

interface GenTract {
  id: string;
  canopyGap: number;
  solarOpportunity: number;
}

/** Invented tracts with unique ids; gaps in [0, 25] (zero is frequent), solar in [0, 100]. */
const tractsArb: fc.Arbitrary<GenTract[]> = fc
  .array(
    fc.record({
      canopyGap: fc.oneof(
        { weight: 1, arbitrary: fc.constant(0) },
        { weight: 4, arbitrary: fc.double({ min: 0, max: 25, noNaN: true }) },
      ),
      solarOpportunity: fc.double({ min: 0, max: 100, noNaN: true }),
    }),
    { minLength: 1, maxLength: 60 },
  )
  .map((rows) => rows.map((r, i) => ({ id: String(i + 1), ...r })));

describe('Property 3: every complete tract gets exactly one recommendation (RP-SB3)', () => {
  it('returns one valid, self-consistent entry per complete tract', () => {
    fc.assert(
      fc.property(tractsArb, (tracts) => {
        const result = recommendFor(tracts);
        expect(result.size).toBe(tracts.length);

        const medians = {
          canopyGap: median(tracts.map((t) => t.canopyGap)),
          solarOpportunity: median(tracts.map((t) => t.solarOpportunity)),
        };

        for (const tract of tracts) {
          const entry = result.get(tract.id);
          expect(entry).toBeDefined();
          if (!entry) continue;
          expect(TYPES).toContain(entry.type);
          expect(entry.type).toBe(classifyTract(tract, medians));
          expect(entry.reason.length).toBeGreaterThan(0);
        }
      }),
      { numRuns: 200 },
    );
  });
});
