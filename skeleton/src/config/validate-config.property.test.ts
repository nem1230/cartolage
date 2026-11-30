import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { ConfigError } from './types';
import type { AppConfig } from './types';
import { defineApp, validateConfig } from './define-app';

// Feature: skeleton-core, Property 18: Config validation reports all issues

interface Item {
  id: string;
}

function baseConfig(): AppConfig<Item> {
  return {
    id: 'sample-app',
    title: 'Sample app',
    initialArea: { kind: 'radius', center: [10, 20], radius: 5, unit: 'km' },
    initialCenter: [10, 20],
    adapters: [
      { id: 'adapter-a', label: 'Adapter A', attribution: 'Invented data', fixture: async () => ({ type: 'FeatureCollection', features: [] }) },
    ],
    layers: [
      { id: 'layer-a', source: 'adapter-a', type: 'points', legend: { title: 'Layer A' } },
    ],
    scoring: {
      id: 'model-a',
      factors: [
        {
          id: 'f1',
          label: 'Factor 1',
          value: () => 1,
          direction: 'higher-is-better',
          normalize: 'minmax',
          defaultWeight: 1,
        },
      ],
    },
    getItemId: (item) => item.id,
    toItem: () => ({ id: 'x' }),
    collection: { bucketLabels: ['One'] },
    demoBannerText: 'Demo data',
  };
}

const MISSING_FIELDS = [
  'id',
  'title',
  'initialArea',
  'adapters',
  'layers',
  'scoring',
  'getItemId',
  'toItem',
  'collection',
  'demoBannerText',
] as const;

const CENTER_DEFECTS = ['none', 'missing', 'lng-range', 'lat-range', 'nan', 'wrong-length'] as const;
type CenterDefect = (typeof CENTER_DEFECTS)[number];

const arbDefects = fc.record({
  missing: fc.uniqueArray(fc.constantFrom(...MISSING_FIELDS)),
  center: fc.constantFrom<CenterDefect>(...CENTER_DEFECTS),
  dangling: fc.integer({ min: 0, max: 3 }),
  dupLayer: fc.boolean(),
  dupAdapter: fc.boolean(),
});

describe('Property 18: Config validation reports all issues', () => {
  it('reports one matching issue per injected defect, and accepts defect-free configs', () => {
    fc.assert(
      fc.property(arbDefects, (d) => {
        const cfg = baseConfig();
        const c = cfg as unknown as Record<string, unknown>;
        const expected: string[] = [];

        for (const f of d.missing) {
          delete c[f];
          expected.push(`Missing required field: ${f === 'collection' ? 'collection.bucketLabels' : f}`);
        }

        switch (d.center) {
          case 'missing':
            delete c.initialCenter;
            expected.push('Missing required field: initialCenter');
            break;
          case 'lng-range':
            c.initialCenter = [181, 0];
            expected.push('Invalid initialCenter');
            break;
          case 'lat-range':
            c.initialCenter = [0, -91];
            expected.push('Invalid initialCenter');
            break;
          case 'nan':
            c.initialCenter = [Number.NaN, 0];
            expected.push('Invalid initialCenter');
            break;
          case 'wrong-length':
            c.initialCenter = [1, 2, 3];
            expected.push('Invalid initialCenter');
            break;
          case 'none':
            break;
        }

        const hasAdapters = Array.isArray(c.adapters);
        const hasLayers = Array.isArray(c.layers);

        if (hasAdapters && hasLayers) {
          for (let i = 0; i < d.dangling; i++) {
            cfg.layers.push({
              id: `dangling-${i}`,
              source: `ghost-${i}`,
              type: 'points',
              legend: { title: 'Dangling' },
            });
            expected.push(`dangling-${i}|ghost-${i}`);
          }
        }
        if (hasLayers && d.dupLayer) {
          cfg.layers.push({ ...cfg.layers[0]! });
          expected.push('Duplicate layer id: "layer-a"');
        }
        if (hasAdapters && d.dupAdapter) {
          cfg.adapters.push({ ...cfg.adapters[0]! });
          expected.push('Duplicate adapter id: "adapter-a"');
        }

        if (expected.length === 0) {
          expect(() => validateConfig(cfg)).not.toThrow();
          expect(defineApp(cfg)).toBe(cfg);
          return;
        }

        let error: unknown;
        try {
          validateConfig(cfg);
        } catch (e) {
          error = e;
        }
        expect(error).toBeInstanceOf(ConfigError);
        const issues = (error as ConfigError).issues;
        for (const exp of expected) {
          const parts = exp.split('|');
          const matches = issues.filter((i) => parts.every((p) => i.includes(p)));
          expect(matches.length, `no issue for defect "${exp}" in ${JSON.stringify(issues)}`).toBeGreaterThanOrEqual(1);
        }
        expect(issues.length).toBe(expected.length);
        expect(() => defineApp(cfg)).toThrow(ConfigError);
      }),
      { numRuns: 200 },
    );
  });
});
