import { describe, expect, it } from 'vitest';
import type { LngLat } from '../area/index';
import { ConfigError, defineApp, validateConfig, type AppConfig } from './index';

interface Thing {
  id: string;
  size: number;
}

function makeConfig(): AppConfig<Thing> {
  return {
    id: 'sample',
    title: 'Sample App',
    initialArea: { kind: 'radius', center: [10, 20], radius: 5, unit: 'km' },
    initialCenter: [10, 20],
    adapters: [
      { id: 'things', label: 'Things', attribution: 'Invented data', fixture: async () => ({ type: 'FeatureCollection', features: [] }) },
    ],
    layers: [{ id: 'size-layer', source: 'things', type: 'points', legend: { title: 'Size' } }],
    scoring: {
      id: 'sample-model',
      factors: [
        {
          id: 'size',
          label: 'Size',
          value: (t) => t.size,
          direction: 'higher-is-better',
          normalize: 'minmax',
          defaultWeight: 1,
        },
      ],
    },
    getItemId: (t) => t.id,
    toItem: (f) => ({ id: String(f.properties?.id), size: Number(f.properties?.size) }),
    collection: { bucketLabels: ['First', 'Second'] },
    demoBannerText: 'Demo data in use.',
  };
}

function issuesOf(config: AppConfig<Thing>): string[] {
  try {
    validateConfig(config);
  } catch (e) {
    expect(e).toBeInstanceOf(ConfigError);
    return (e as ConfigError).issues;
  }
  throw new Error('expected validateConfig to throw');
}

describe('defineApp', () => {
  it('returns a valid config with the same object identity', () => {
    const config = makeConfig();
    expect(defineApp(config)).toBe(config);
  });
  it('treats the rowActions slot as optional and does not validate it, like controls', () => {
    const without = makeConfig();
    expect(defineApp(without).rowActions).toBeUndefined();
    const RowAction = (): null => null;
    const withSlot: AppConfig<Thing> = { ...makeConfig(), rowActions: RowAction };
    expect(defineApp(withSlot).rowActions).toBe(RowAction);
  });

  it('reports a missing required field by name', () => {
    const config = makeConfig();
    delete (config as unknown as Record<string, unknown>).title;
    expect(issuesOf(config)).toEqual(['Missing required field: title']);
    expect(() => defineApp(config)).toThrow(ConfigError);
  });

  it('names both the layer and the source for a dangling layer source', () => {
    const config = makeConfig();
    config.layers = [{ id: 'orphan-layer', source: 'nowhere', type: 'points', legend: { title: 'X' } }];
    const issues = issuesOf(config);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toContain('"orphan-layer"');
    expect(issues[0]).toContain('"nowhere"');
  });

  it('reports an invalid center', () => {
    const config = makeConfig();
    config.initialCenter = [200, 20] as LngLat;
    const issues = issuesOf(config);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatch(/^Invalid initialCenter/);
  });
});
