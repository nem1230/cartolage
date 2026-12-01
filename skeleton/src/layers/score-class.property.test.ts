import fc from 'fast-check';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { describe, expect, it } from 'vitest';
import { lightTokens } from '../ui/tokens';
import { computeBreaks, scoreToLegendClass } from './legend';
import { createLayerRegistry } from './registry';

const NUM_RUNS = 200;

const rangeArb = fc
  .tuple(fc.integer({ min: -1000, max: 1000 }), fc.integer({ min: 1, max: 1000 }))
  .map(([min, span]) => ({ min, max: min + span }));
const classesArb = fc.integer({ min: 1, max: 5 });

const nonFiniteArb = fc.constantFrom(NaN, Infinity, -Infinity);

/** Finite scores below, inside, and above the range. */
const finiteScoreArb = (range: { min: number; max: number }): fc.Arbitrary<number> => {
  const span = range.max - range.min;
  return fc.oneof(
    fc.double({ min: range.min - 1000, max: range.min, noNaN: true }),
    fc.double({ min: range.min, max: range.max, noNaN: true }),
    fc.double({ min: range.max, max: range.max + 1000, noNaN: true }),
    fc.integer({ min: 0, max: 20 }).map((k) => range.min + (span * k) / 20),
  );
};

interface FeatureStateCall {
  source: string;
  id: number;
  state: { class: number };
}

/** Recording stub: only the calls the registry paint path makes. */
function createStubMap(): { map: MapLibreMap; calls: FeatureStateCall[] } {
  const calls: FeatureStateCall[] = [];
  const sources = new Set<string>();
  const layers = new Set<string>();
  const stub = {
    getSource: (id: string) => (sources.has(id) ? {} : undefined),
    addSource: (id: string) => void sources.add(id),
    getLayer: (id: string) => (layers.has(id) ? {} : undefined),
    addLayer: (layer: { id: string }) => void layers.add(layer.id),
    setFeatureState: (target: { source: string; id: number }, state: { class: number }) =>
      void calls.push({ source: target.source, id: target.id, state }),
  };
  return { map: stub as unknown as MapLibreMap, calls };
}

describe('RP-SB4: paint class equals legend class', () => {
  it('scoreToLegendClass returns an in-range index for finite scores, with clamping at the ends', () => {
    /**
     * **Validates: Requirements 13.1, 13.4, 13.9, 13.11**
     */
    fc.assert(
      fc.property(rangeArb, classesArb, fc.nat(), (range, classes, seed) => {
        const breaks = computeBreaks([range.min, range.max], classes);
        expect(breaks).not.toBeNull();
        if (!breaks) return;
        const score = fc.sample(finiteScoreArb(range), { numRuns: 1, seed })[0] as number;
        const cls = scoreToLegendClass(score, breaks);
        expect(typeof cls).toBe('number');
        const idx = cls as number;
        expect(Number.isInteger(idx)).toBe(true);
        expect(idx).toBeGreaterThanOrEqual(0);
        expect(idx).toBeLessThan(breaks.classCount);
        if (score <= range.min) expect(idx).toBe(0);
        if (score >= range.max) expect(idx).toBe(breaks.classCount - 1);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('scoreToLegendClass returns no-data for NaN and infinities', () => {
    /**
     * **Validates: Requirements 13.1, 13.4, 13.9, 13.11**
     */
    fc.assert(
      fc.property(rangeArb, classesArb, nonFiniteArb, (range, classes, score) => {
        const breaks = computeBreaks([range.min, range.max], classes);
        if (!breaks) throw new Error('breaks expected');
        expect(scoreToLegendClass(score, breaks)).toBe('no-data');
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('class written by setRuntimeValues equals the legend class index, with No data only for no-data', () => {
    /**
     * **Validates: Requirements 13.1, 13.4, 13.9, 13.11**
     */
    fc.assert(
      fc.property(
        rangeArb,
        classesArb,
        fc.integer({ min: 1, max: 12 }),
        fc.nat(),
        (range, classes, featureCount, seed) => {
          const registry = createLayerRegistry(lightTokens);
          registry.register({
            id: 'rv',
            source: 'src',
            type: 'runtime-value',
            palette: 'viridis',
            range,
            legend: { title: 'Runtime', classes },
          });
          const data: GeoJSON.FeatureCollection = {
            type: 'FeatureCollection',
            features: Array.from({ length: featureCount }, (_, i) => ({
              type: 'Feature' as const,
              id: i + 1,
              properties: {},
              geometry: { type: 'Point' as const, coordinates: [0, 0] },
            })),
          };
          const { map, calls } = createStubMap();
          registry.mount(map, 'src', data);

          // Mixed values: finite (below/inside/above), non-finite, and missing.
          const scoreArb = fc.oneof(finiteScoreArb(range), nonFiniteArb, fc.constant(undefined), fc.constant(null));
          const sampled = fc.sample(fc.array(scoreArb, { minLength: featureCount, maxLength: featureCount }), {
            numRuns: 1,
            seed,
          })[0] as Array<number | null | undefined>;
          const values: Record<string, number | null | undefined> = {};
          sampled.forEach((v, i) => {
            values[String(i + 1)] = v;
          });

          calls.length = 0;
          registry.setRuntimeValues(map, 'rv', values);
          expect(calls).toHaveLength(featureCount);

          const legend = registry.legend('rv', data);
          const breaks = computeBreaks([range.min, range.max], Math.min(classes, lightTokens.palettes.viridis.length));
          if (!breaks) throw new Error('breaks expected');
          const noDataClasses = legend.classes.filter((c) => c.noData === true);
          expect(noDataClasses).toHaveLength(1);

          for (const call of calls) {
            const raw = values[String(call.id)];
            const expected = scoreToLegendClass(typeof raw === 'number' ? raw : NaN, breaks);
            const painted = call.state.class;
            if (expected === 'no-data') {
              expect(painted).toBe(-1);
              expect(noDataClasses[0]).toBeDefined();
            } else {
              expect(painted).toBe(expected);
              const legendClass = legend.classes[painted];
              expect(legendClass).toBeDefined();
              expect(legendClass?.noData).not.toBe(true);
            }
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
