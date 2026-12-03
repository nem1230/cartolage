import { describe, expect, it } from 'vitest';
import type { AreaQuery } from '../area/index';
import { runAdapterContract } from '../testing/adapter-contract';
import {
  AdapterFailureError,
  UnknownAdapterError,
  createAdapterRegistry,
  type DataAdapter,
} from './index';

type Props = Record<string, unknown>;

const area: AreaQuery = { kind: 'radius', center: [-112.074, 33.4484], radius: 10, unit: 'mi' };

function sample(name: string): GeoJSON.FeatureCollection<GeoJSON.Geometry, Props> {
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [-112.07, 33.45] },
        properties: { id: name },
      },
    ],
  };
}

function fixtureAdapter(extra: Partial<DataAdapter> = {}): DataAdapter {
  return {
    id: 'sample',
    label: 'Sample',
    attribution: 'Invented Sample Source',
    fixture: async () => sample('fixture'),
    ...extra,
  };
}

describe('adapter registry data label', () => {
  it('carries a string dataLabel on a fixture result without changing the mode', async () => {
    const reg = createAdapterRegistry([fixtureAdapter({ dataMode: 'live', dataLabel: 'Snapshot data' })]);
    const result = await reg.load('sample', area);
    expect(result.dataLabel).toBe('Snapshot data');
    expect(result.dataMode).toBe('live');
  });
  it('reads a function dataLabel after the load, so it can depend on what was loaded', async () => {
    let builtOn = 'unknown';
    const reg = createAdapterRegistry([
      fixtureAdapter({
        dataMode: 'live',
        dataLabel: () => `built ${builtOn}`,
        fixture: async () => {
          builtOn = '2026-01-02';
          return sample('fixture');
        },
      }),
    ]);
    expect((await reg.load('sample', area)).dataLabel).toBe('built 2026-01-02');
  });
  it('carries the label on a successful fetch', async () => {
    const reg = createAdapterRegistry([
      {
        id: 'sample',
        label: 'Sample',
        attribution: 'Invented Sample Source',
        dataLabel: 'Fetched label',
        fetch: async () => sample('live'),
      },
    ]);
    const result = await reg.load('sample', area);
    expect(result.source).toBe('live');
    expect(result.dataLabel).toBe('Fetched label');
  });
  it('has no dataLabel when the adapter declares none, or the label is empty or undefined', async () => {
    for (const dataLabel of [undefined, '', '   ', () => undefined]) {
      const reg = createAdapterRegistry([fixtureAdapter({ dataLabel })]);
      const result = await reg.load('sample', area);
      expect('dataLabel' in result).toBe(false);
    }
  });
  it('ignores a dataLabel function that throws', async () => {
    const reg = createAdapterRegistry([
      fixtureAdapter({
        dataLabel: () => {
          throw new Error('boom');
        },
      }),
    ]);
    const result = await reg.load('sample', area);
    expect('dataLabel' in result).toBe(false);
    expect(result.data.features.length).toBeGreaterThan(0);
  });
  it('does not put the adapter label on data from its demo fallback source', async () => {
    const reg = createAdapterRegistry([
      {
        id: 'sample',
        label: 'Sample',
        attribution: 'Invented Sample Source',
        dataLabel: 'Fetched label',
        fetch: async () => {
          throw new Error('network down');
        },
        fallback: { id: 'fb', load: async () => sample('fb') },
      },
    ]);
    const result = await reg.load('sample', area);
    expect(result.source).toBe('fallback');
    expect('dataLabel' in result).toBe(false);
  });
  it("puts the fallback's own dataLabel on fallback data, read after its load", async () => {
    let reason = 'unknown';
    const reg = createAdapterRegistry([
      {
        id: 'sample',
        label: 'Sample',
        attribution: 'Invented Sample Source',
        dataLabel: 'Fetched label',
        fetch: async () => {
          reason = 'too far';
          throw new Error('not available');
        },
        fallback: { id: 'fb', dataLabel: () => `Fallback: ${reason}`, load: async () => sample('fb') },
      },
    ]);
    const result = await reg.load('sample', area);
    expect(result.source).toBe('fallback');
    expect(result.dataMode).toBe('demo');
    expect(result.dataLabel).toBe('Fallback: too far');
  });
  it('has no dataLabel on fallback data when the fallback label is empty or undefined', async () => {
    for (const dataLabel of [undefined, '', () => undefined]) {
      const reg = createAdapterRegistry([
        {
          id: 'sample',
          label: 'Sample',
          attribution: 'Invented Sample Source',
          fetch: async () => {
            throw new Error('network down');
          },
          fallback: { id: 'fb', dataLabel, load: async () => sample('fb') },
        },
      ]);
      expect('dataLabel' in (await reg.load('sample', area))).toBe(false);
    }
  });
});
describe('adapter registry data mode', () => {
  it('fixture-only adapter defaults to demo', async () => {
    const reg = createAdapterRegistry([fixtureAdapter()]);
    const result = await reg.load('sample', area);
    expect(result.dataMode).toBe('demo');
    expect(result.source).toBe('fixture');
  });

  it("fixture-only adapter is 'live' when declared", async () => {
    const reg = createAdapterRegistry([fixtureAdapter({ dataMode: 'live' })]);
    const result = await reg.load('sample', area);
    expect(result.dataMode).toBe('live');
    expect(result.source).toBe('fixture');
  });

  it("fallback path returns the fallback's mode", async () => {
    const failingFetch = async (): Promise<GeoJSON.FeatureCollection<GeoJSON.Geometry, Props>> => {
      throw new Error('network down');
    };
    const defaultMode = createAdapterRegistry([
      {
        id: 'sample',
        label: 'Sample',
        attribution: 'Invented Sample Source',
        fetch: failingFetch,
        fallback: { id: 'fb', load: async () => sample('fb') },
      },
    ]);
    const r1 = await defaultMode.load('sample', area);
    expect(r1.source).toBe('fallback');
    expect(r1.dataMode).toBe('demo');

    const liveMode = createAdapterRegistry([
      {
        id: 'sample',
        label: 'Sample',
        attribution: 'Invented Sample Source',
        fetch: failingFetch,
        fallback: { id: 'fb', dataMode: 'live', load: async () => sample('fb') },
      },
    ]);
    const r2 = await liveMode.load('sample', area);
    expect(r2.source).toBe('fallback');
    expect(r2.dataMode).toBe('live');
  });

  it('throws AdapterFailureError when primary and fallback both fail', async () => {
    const reg = createAdapterRegistry([
      {
        id: 'sample',
        label: 'Sample',
        attribution: 'Invented Sample Source',
        fetch: async () => {
          throw new Error('primary');
        },
        fallback: {
          id: 'fb',
          load: async () => {
            throw new Error('secondary');
          },
        },
      },
    ]);
    await expect(reg.load('sample', area)).rejects.toBeInstanceOf(AdapterFailureError);
  });
});

describe('runAdapterContract', () => {
  it('passes for a sample adapter', async () => {
    await expect(runAdapterContract(fixtureAdapter(), area)).resolves.toBeUndefined();
  });

  it('fails for an adapter with an empty attribution', async () => {
    await expect(runAdapterContract(fixtureAdapter({ attribution: '' }), area)).rejects.toThrow(
      /attribution/,
    );
  });
});

describe('registry lookups', () => {
  it('attributions() lists each adapter attribution', () => {
    const reg = createAdapterRegistry([
      fixtureAdapter({ id: 'a', attribution: 'Source A' }),
      fixtureAdapter({ id: 'b', attribution: 'Source B' }),
    ]);
    expect(reg.attributions()).toEqual(['Source A', 'Source B']);
  });

  it('unknown adapter id throws UnknownAdapterError', async () => {
    const reg = createAdapterRegistry([fixtureAdapter()]);
    await expect(reg.load('missing', area)).rejects.toBeInstanceOf(UnknownAdapterError);
  });
});
