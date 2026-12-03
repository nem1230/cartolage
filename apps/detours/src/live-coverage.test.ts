import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DataModeBanner, distanceBetween } from '@cartolage/skeleton';
import type { LngLat, MapOverlaySpec } from '@cartolage/skeleton';
import { PHOENIX_CENTER } from './adapters/place-item';
import {
  LIVE_COVERAGE_LAYER_ID,
  LIVE_COVERAGE_SOURCE_ID,
  coverageFromHeaders,
  getLiveCoverage,
  liveDataLabel,
  setLiveCoverage,
  withLiveCoverage,
} from './live-coverage';
import { detoursMapOverlay } from './map-overlay';

const NOTE = 'Live Tripadvisor results cover 5 mi around the center (Tripadvisor limit)';
const COVERAGE = { center: PHOENIX_CENTER, radiusMi: 5 };
const DEMO_TEXT = 'Demo data: live Tripadvisor ratings unavailable.';

afterEach(() => {
  setLiveCoverage(null);
});

describe('live coverage note', () => {
  it('shows the note in the live data banner when the radius is capped', () => {
    const label = liveDataLabel(COVERAGE);
    expect(label).toBe(`Live data. ${NOTE}`);
    const html = renderToStaticMarkup(
      createElement(DataModeBanner, { dataMode: 'live', demoBannerText: DEMO_TEXT, ...(label ? { label } : {}) }),
    );
    expect(html).toContain(NOTE);
    expect(html).toContain('role="status"');
  });

  it('keeps the plain banner when nothing was capped', () => {
    expect(liveDataLabel(null)).toBeUndefined();
    const html = renderToStaticMarkup(createElement(DataModeBanner, { dataMode: 'live', demoBannerText: DEMO_TEXT }));
    expect(html).toContain('Live data');
    expect(html).not.toContain('Tripadvisor limit');
  });

  it('reads the coverage from the response headers', () => {
    const h = (o: Record<string, string>) => new Headers(o);
    expect(coverageFromHeaders(h({ 'X-Radius-Clamped': 'true', 'X-Live-Radius-Mi': '5' }), PHOENIX_CENTER)).toEqual(
      COVERAGE,
    );
    expect(coverageFromHeaders(h({ 'X-Radius-Clamped': 'false', 'X-Live-Radius-Mi': '5' }), PHOENIX_CENTER)).toBeNull();
    expect(coverageFromHeaders(h({}), PHOENIX_CENTER)).toBeNull();
  });
});

describe('live coverage outline', () => {
  const base: MapOverlaySpec = {
    sources: { other: { type: 'FeatureCollection', features: [] } },
    layers: [{ id: 'other-line', type: 'line', source: 'other' }],
  };

  it('leaves the overlay unchanged without coverage', () => {
    expect(withLiveCoverage(base, null, 'light')).toBe(base);
  });

  it.each(['light', 'night'] as const)('adds a dashed 5 mi circle under the other layers (%s)', (theme) => {
    const spec = withLiveCoverage(base, COVERAGE, theme);
    expect(spec.layers.map((l) => l.id)).toEqual([LIVE_COVERAGE_LAYER_ID, 'other-line']);
    const layer = spec.layers[0] as { type: string; paint: Record<string, unknown> };
    expect(layer.type).toBe('line');
    expect(layer.paint['line-dasharray']).toEqual([2, 2]);
    const ring = (spec.sources[LIVE_COVERAGE_SOURCE_ID]?.features[0]?.geometry as GeoJSON.Polygon).coordinates[0] ?? [];
    expect(ring.length).toBeGreaterThan(8);
    for (const p of ring) expect(distanceBetween(PHOENIX_CENTER, p as LngLat, 'mi')).toBeCloseTo(5, 1);
    expect(spec.sources.other).toBe(base.sources.other);
  });

  it('is part of the Detours map overlay only while the coverage is set', () => {
    const ids = () => detoursMapOverlay({ theme: 'light', items: [] }).layers.map((l) => l.id);
    expect(ids()).not.toContain(LIVE_COVERAGE_LAYER_ID);
    const listener = vi.fn();
    const stop = detoursMapOverlay.subscribe?.(listener);
    setLiveCoverage(COVERAGE);
    expect(listener).toHaveBeenCalled();
    expect(getLiveCoverage()).toEqual(COVERAGE);
    expect(ids()).toContain(LIVE_COVERAGE_LAYER_ID);
    setLiveCoverage(null);
    expect(ids()).not.toContain(LIVE_COVERAGE_LAYER_ID);
    stop?.();
  });
});
