import { describe, expect, it } from 'vitest';
import { defineApp, resolveItemLabel, type AppConfig } from './index';

interface Thing {
  id: string;
  name: string;
}

function makeConfig(extra: Partial<AppConfig<Thing>> = {}): AppConfig<Thing> {
  return {
    id: 'sample',
    title: 'Sample App',
    initialArea: { kind: 'radius', center: [10, 20], radius: 5, unit: 'km' },
    initialCenter: [10, 20],
    adapters: [
      { id: 'things', label: 'Things', attribution: 'Invented data', fixture: async () => ({ type: 'FeatureCollection', features: [] }) },
    ],
    layers: [{ id: 'thing-layer', source: 'things', type: 'points', legend: { title: 'Things' } }],
    scoring: {
      id: 'sample-model',
      factors: [
        {
          id: 'size',
          label: 'Size',
          value: () => 1,
          direction: 'higher-is-better',
          normalize: 'minmax',
          defaultWeight: 1,
        },
      ],
    },
    getItemId: (t) => t.id,
    toItem: (f) => ({ id: String(f.properties?.id), name: String(f.properties?.name) }),
    collection: { bucketLabels: ['First'] },
    demoBannerText: 'Demo data in use.',
    ...extra,
  };
}

const item: Thing = { id: '3', name: 'Area 3' };

describe('resolveItemLabel', () => {
  it('uses getItemLabel when present', () => {
    const config = makeConfig({ getItemLabel: (t) => t.name });
    expect(resolveItemLabel(config)(item)).toBe('Area 3');
  });

  it('falls back to getItemId when getItemLabel is absent', () => {
    expect(resolveItemLabel(makeConfig())(item)).toBe('3');
  });

  it('defineApp accepts configs with and without getItemLabel', () => {
    expect(() => defineApp(makeConfig())).not.toThrow();
    expect(() => defineApp(makeConfig({ getItemLabel: (t) => t.name }))).not.toThrow();
  });
});
