import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdapterValidationError, createAdapterRegistry } from '@cartolage/skeleton';
import type { AreaQuery } from '@cartolage/skeleton';
import { createDetoursAdapter, DETOURS_ATTRIBUTION, enrichAndFilter } from './detours-adapter';
import { detoursScoringModel } from '../scoring-model';
import { getLiveCoverage, setLiveCoverage } from '../live-coverage';

// Invented sample data only. `fetch` is stubbed; the network is never used.

const PHOENIX: [number, number] = [-112.074, 33.4484];
const TEMPE: [number, number] = [-111.94, 33.4255]; // about 8 mi from Phoenix
const FLAGSTAFF: [number, number] = [-111.65, 35.2]; // well over 100 mi away

const radiusMi = (radius: number): AreaQuery => ({ kind: 'radius', center: PHOENIX, radius, unit: 'mi' });

interface FeatureSpec {
  id: number;
  at: [number, number];
  category: 'food' | 'attractions';
  extra?: Record<string, unknown>;
  omit?: string;
}

function feature(spec: FeatureSpec): GeoJSON.Feature {
  const properties: Record<string, unknown> = {
    name: `Invented Place ${spec.id}`,
    category: spec.category,
    rating: 4,
    num_reviews: 50,
    review_dates: ['2026-01-01'],
    ...spec.extra,
  };
  if (spec.omit) delete properties[spec.omit];
  return { type: 'Feature', id: spec.id, geometry: { type: 'Point', coordinates: spec.at }, properties };
}

const collection = (...features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features,
});

const liveFeature = (spec: Omit<FeatureSpec, 'extra'> & { extra?: Record<string, unknown> }): GeoJSON.Feature =>
  feature({ ...spec, extra: { location_id: `live-${spec.id}`, demo_data: false, ...spec.extra } });

const demoFeature = (spec: Omit<FeatureSpec, 'extra'> & { extra?: Record<string, unknown> }): GeoJSON.Feature =>
  feature({ ...spec, extra: { osm_id: 9000 + spec.id, demo_data: true, ...spec.extra } });

const DEMO_FILE = collection(
  demoFeature({ id: 1, at: TEMPE, category: 'food' }),
  demoFeature({ id: 2, at: FLAGSTAFF, category: 'attractions' }),
  demoFeature({ id: 3, at: PHOENIX, category: 'attractions' }),
);

const json = (body: unknown, init?: ResponseInit): Response =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' }, ...init });

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response>;

function stubFetch(places: Handler): ReturnType<typeof vi.fn> {
  const mock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith('/data/places.geojson')) return Promise.resolve(json(DEMO_FILE));
    return Promise.resolve(places(url, init));
  });
  vi.stubGlobal('fetch', mock);
  return mock;
}

const load = (area: AreaQuery) =>
  createAdapterRegistry([createDetoursAdapter(detoursScoringModel)]).load('detours-places', area);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  setLiveCoverage(null);
});

describe('request URL', () => {
  it('carries lat, lng, and radiusMi', async () => {
    const mock = stubFetch(() => json(collection(liveFeature({ id: 1, at: TEMPE, category: 'food' }))));
    await load(radiusMi(25));
    const url = new URL(String(mock.mock.calls[0]?.[0]), 'http://localhost');
    expect(url.pathname).toBe('/api/places');
    expect(url.searchParams.get('lat')).toBe('33.4484');
    expect(url.searchParams.get('lng')).toBe('-112.074');
    expect(url.searchParams.get('radiusMi')).toBe('25');
  });

  it('converts a km radius to miles', async () => {
    const mock = stubFetch(() => json(collection(liveFeature({ id: 1, at: TEMPE, category: 'food' }))));
    await load({ kind: 'radius', center: PHOENIX, radius: 40.2336, unit: 'km' });
    const url = new URL(String(mock.mock.calls[0]?.[0]), 'http://localhost');
    expect(Number(url.searchParams.get('radiusMi'))).toBeCloseTo(25, 6);
  });
});

describe('live mode', () => {
  it('resolves live through the registry', async () => {
    stubFetch(() =>
      json(
        collection(
          liveFeature({ id: 1, at: TEMPE, category: 'food' }),
          liveFeature({ id: 2, at: PHOENIX, category: 'attractions' }),
        ),
      ),
    );
    const result = await load(radiusMi(25));
    expect(result.dataMode).toBe('live');
    expect(result.source).toBe('live');
    expect(result.data.features).toHaveLength(2);
    // Without a capped radius Detours keeps the shell's default banner text ("Live data").
    expect('dataLabel' in result).toBe(false);
    expect(getLiveCoverage()).toBeNull();
  });

  it('keeps a partial 200 live, with recency_value null where review_dates is null', async () => {
    stubFetch((_url) =>
      json(
        collection(
          liveFeature({ id: 1, at: TEMPE, category: 'food', extra: { review_dates: null } }),
          liveFeature({ id: 2, at: PHOENIX, category: 'attractions' }),
        ),
        { headers: { 'Content-Type': 'application/json', 'X-Partial': 'true' } },
      ),
    );
    const result = await load(radiusMi(25));
    expect(result.dataMode).toBe('live');
    const byId = new Map(result.data.features.map((f) => [f.id, f.properties]));
    expect(byId.get(1)?.recency_value).toBeNull();
    expect(typeof byId.get(2)?.recency_value).toBe('number');
  });
});

describe('capped live search radius', () => {
  const NOTE = 'Live Tripadvisor results cover 5 mi around the center (Tripadvisor limit)';
  const clampedResponse = (clamped: string, liveRadius = '5') => () =>
    json(collection(liveFeature({ id: 1, at: PHOENIX, category: 'food' })), {
      headers: { 'Content-Type': 'application/json', 'X-Radius-Clamped': clamped, 'X-Live-Radius-Mi': liveRadius },
    });

  it('adds the note to the live data label and records the 5 mi circle', async () => {
    stubFetch(clampedResponse('true'));
    const result = await load(radiusMi(25));
    expect(result.dataMode).toBe('live');
    expect(result.dataLabel).toBe(`Live data. ${NOTE}`);
    expect(getLiveCoverage()).toEqual({ center: PHOENIX, radiusMi: 5 });
  });

  it('shows no note when the radius was not capped or the header is malformed', async () => {
    for (const [clamped, live] of [['false', '5'], ['true', 'abc'], ['true', '0']] as const) {
      setLiveCoverage({ center: PHOENIX, radiusMi: 5 });
      stubFetch(clampedResponse(clamped, live));
      const result = await load(radiusMi(25));
      expect('dataLabel' in result).toBe(false);
      expect(getLiveCoverage()).toBeNull();
    }
  });

  it('clears the note and circle when demo data is shown', async () => {
    stubFetch(clampedResponse('true'));
    await load(radiusMi(25));
    expect(getLiveCoverage()).not.toBeNull();
    stubFetch(() => new Response('{}', { status: 502 }));
    const result = await load(radiusMi(25));
    expect(result.dataMode).toBe('demo');
    expect('dataLabel' in result).toBe(false);
    expect(getLiveCoverage()).toBeNull();
  });
});

describe('fallback to demo', () => {
  const expectDemo = async (area: AreaQuery) => {
    const result = await load(area);
    expect(result.dataMode).toBe('demo');
    expect(result.source).toBe('fallback');
    // Flagstaff is outside a 25 mi radius; Tempe and Phoenix are inside.
    expect(result.data.features.map((f) => f.id).sort()).toEqual([1, 3]);
  };

  it('falls back when fetch throws', async () => {
    stubFetch(() => {
      throw new TypeError('network down');
    });
    await expectDemo(radiusMi(25));
  });

  it.each([429, 502, 503])('falls back on HTTP %i', async (status) => {
    stubFetch(() => new Response('{}', { status }));
    await expectDemo(radiusMi(25));
  });

  it('falls back when the registry timeout elapses', async () => {
    vi.useFakeTimers();
    stubFetch(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        }) as unknown as Response,
    );
    const pending = load(radiusMi(25));
    await vi.advanceTimersByTimeAsync(8000);
    const result = await pending;
    expect(result.dataMode).toBe('demo');
    expect(result.data.features.map((f) => f.id).sort()).toEqual([1, 3]);
  });
});

describe('validation', () => {
  it('throws AdapterValidationError naming "detours-places" when a required property is missing', async () => {
    const bad = collection(liveFeature({ id: 1, at: TEMPE, category: 'food', omit: 'rating' }));
    stubFetch(() => json(bad));
    const adapter = createDetoursAdapter(detoursScoringModel);
    const err = await adapter.fetch!(radiusMi(25)).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AdapterValidationError);
    expect((err as AdapterValidationError).adapterId).toBe('detours-places');
    expect((err as AdapterValidationError).message).toContain('"rating"');
  });
});

describe('demo and category_code derivation', () => {
  it('sets location_id from osm_id for demo features', async () => {
    stubFetch(() => new Response('{}', { status: 503 }));
    const result = await load(radiusMi(25));
    const byId = new Map(result.data.features.map((f) => [f.id, f.properties]));
    expect(byId.get(1)?.location_id).toBe('9001');
    expect(byId.get(3)?.location_id).toBe('9003');
  });

  it('derives category_code 0 for food and 1 for attractions on the live path, overwriting bad values', async () => {
    stubFetch(() =>
      json(
        collection(
          liveFeature({ id: 1, at: TEMPE, category: 'food', extra: { category_code: 1 } }),
          liveFeature({ id: 2, at: PHOENIX, category: 'attractions', extra: { category_code: 'nope' } }),
          liveFeature({ id: 3, at: PHOENIX, category: 'food' }),
        ),
      ),
    );
    const result = await load(radiusMi(25));
    const code = (id: number) => result.data.features.find((f) => f.id === id)?.properties.category_code;
    expect(code(1)).toBe(0);
    expect(code(2)).toBe(1);
    expect(code(3)).toBe(0);
  });

  it('derives category_code on the demo path, overwriting bad values', async () => {
    const dirty = collection(
      demoFeature({ id: 1, at: TEMPE, category: 'food', extra: { category_code: 1 } }),
      demoFeature({ id: 2, at: PHOENIX, category: 'attractions', extra: { category_code: 'x' } }),
    );
    const out = enrichAndFilter(dirty, { kind: 'radius', center: PHOENIX, radius: 25, unit: 'mi' });
    expect(out.features.map((f) => f.properties.category_code)).toEqual([0, 1]);
  });
});

describe('attribution', () => {
  it('names every data source', () => {
    expect(DETOURS_ATTRIBUTION).toBe('Tripadvisor; OpenStreetMap contributors; OpenFreeMap; OpenMapTiles');
    expect(createDetoursAdapter(detoursScoringModel).attribution).toBe(DETOURS_ATTRIBUTION);
  });
});

describe('static scans of adapters/', () => {
  const dir = dirname(fileURLToPath(import.meta.url));
  const sources = readdirSync(dir)
    .filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f))
    .map((f) => ({ file: f, text: readFileSync(join(dir, f), 'utf8') }));

  it('finds adapter source files', () => {
    expect(sources.length).toBeGreaterThan(0);
  });

  it.each([
    ['localStorage', /localStorage/],
    ['sessionStorage', /sessionStorage/],
    ['indexedDB', /indexedDB/i],
    ['document.cookie', /document\.cookie/],
    ['VITE_ variable', /VITE_/],
    ['API key literal', /TRIPADVISOR_API_KEY|TRIPADVISOR_REFERER|X-API-Key/],
  ])('has no %s', (_label, pattern) => {
    for (const { file, text } of sources) {
      expect(pattern.test(text), `${file} matches ${String(pattern)}`).toBe(false);
    }
  });
});
