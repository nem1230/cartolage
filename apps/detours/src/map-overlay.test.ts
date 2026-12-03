import { describe, expect, it } from 'vitest';
import { contrastRatio, resolveMapOverlay, resolveThemeTokens } from '@cartolage/skeleton';
import type { Collection, ScoredItem, ShellTheme } from '@cartolage/skeleton';
import type { PlaceItem } from './adapters/place-item';
import { getPublishedItinerary, publishItinerary, subscribeItinerary } from './itinerary-store';
import {
  ROUTE_LINES_SOURCE_ID,
  STOP_PINS_SOURCE_ID,
  buildMapOverlay,
  buildRouteLines,
  buildStopPins,
  detoursMapOverlay,
  pinOutlineColor,
  routeMiles,
} from './map-overlay';
import { addStop, createItinerary } from './scheduler/itinerary-state';
import { THEME_BY_MODE } from './theme-override';

function place(id: string, lngLat: [number, number]): PlaceItem {
  return {
    id,
    name: `Place ${id}`,
    category: 'attractions',
    lngLat,
    rating: 4.5,
    numReviews: 50,
    reviewDates: null,
    distanceMi: 1,
    bayesianRating: 4.4,
    recencyValue: null,
    demoData: true,
  };
}

function itinerary(days: Record<string, PlaceItem[]>): Collection<PlaceItem> {
  let c = createItinerary();
  for (const [bucketId, places] of Object.entries(days)) {
    for (const p of places) {
      const r = addStop(c, bucketId, p);
      if (r.ok) c = r.value;
    }
  }
  return c;
}

const THEMES: ShellTheme[] = ['light', 'night'];
const tokensFor = (theme: ShellTheme) => resolveThemeTokens(theme, { themeByMode: THEME_BY_MODE });

describe('buildStopPins', () => {
  it('draws one numbered pin per stop in its day color, at the stop coordinates', () => {
    const tokens = tokensFor('light');
    const c = itinerary({
      'day-1': [place('a', [-112.07, 33.45]), place('b', [-112.0, 33.5])],
      'day-2': [place('c', [-111.9, 33.4])],
    });
    const pins = buildStopPins(c, tokens).features;
    expect(pins.map((f) => [f.properties.day, f.properties.n])).toEqual([
      [1, 1],
      [1, 2],
      [2, 1],
    ]);
    expect(pins.map((f) => f.geometry.coordinates)).toEqual([
      [-112.07, 33.45],
      [-112.0, 33.5],
      [-111.9, 33.4],
    ]);
    expect(pins.map((f) => f.properties.color)).toEqual([
      tokens.categorical[0],
      tokens.categorical[0],
      tokens.categorical[1],
    ]);
  });

  it('is empty for an empty itinerary', () => {
    expect(buildStopPins(createItinerary(), tokensFor('night')).features).toEqual([]);
  });

  it.each(THEMES)('keeps pin numbers at 4.5:1 and the pin outline at 3:1 in the %s Theme', (theme) => {
    const tokens = tokensFor(theme);
    const c = itinerary({
      'day-1': [place('a', [-112.07, 33.45])],
      'day-2': [place('b', [-112.0, 33.5])],
      'day-3': [place('c', [-111.9, 33.4])],
    });
    for (const f of buildStopPins(c, tokens).features) {
      expect(contrastRatio(f.properties.color, f.properties.textColor)).toBeGreaterThanOrEqual(4.5);
    }
    const background = tokens.basemapOverrides[theme]['background']?.['background-color'];
    expect(typeof background).toBe('string');
    expect(contrastRatio(pinOutlineColor(tokens, theme), background as string)).toBeGreaterThanOrEqual(3);
  });
});

describe('buildRouteLines', () => {
  it('draws one line per day with 2+ stops, vertices in stop order as [lng, lat], and none for 0 or 1 stops', () => {
    const tokens = tokensFor('light');
    const c = itinerary({
      'day-1': [place('a', [-112.07, 33.45]), place('b', [-112.0, 33.5]), place('c', [-111.9, 33.4])],
      'day-2': [place('d', [-111.8, 33.3])],
    });
    const lines = buildRouteLines(c, tokens).features;
    expect(lines).toHaveLength(1);
    expect(lines[0]?.geometry.coordinates).toEqual([
      [-112.07, 33.45],
      [-112.0, 33.5],
      [-111.9, 33.4],
    ]);
    expect(lines[0]?.properties.day).toBe(1);
    expect(lines[0]?.properties.color).toBe(tokens.categorical[0]);
  });

  it('labels the line with the haversine total in miles', () => {
    const a: [number, number] = [-112.07, 33.45];
    const b: [number, number] = [-112.0, 33.5];
    const c: [number, number] = [-111.9, 33.4];
    const line = buildRouteLines(itinerary({ 'day-1': [place('a', a), place('b', b), place('c', c)] }), tokensFor('light'))
      .features[0];
    const miles = routeMiles([a, b, c]);
    expect(miles).toBeGreaterThan(0);
    expect(line?.properties.miles).toBeCloseTo(miles, 10);
    expect(line?.properties.label).toBe(`${miles.toFixed(1)} mi`);
  });

  it('updates when a stop moves between days, with nothing left over', () => {
    const tokens = tokensFor('light');
    const before = itinerary({ 'day-1': [place('a', [-112.07, 33.45]), place('b', [-112.0, 33.5])] });
    const after = itinerary({ 'day-1': [place('a', [-112.07, 33.45])], 'day-2': [place('b', [-112.0, 33.5])] });
    expect(buildRouteLines(before, tokens).features).toHaveLength(1);
    expect(buildRouteLines(after, tokens).features).toHaveLength(0);
    expect(buildStopPins(after, tokens).features.map((f) => f.properties.day)).toEqual([1, 2]);
  });
});

describe('buildMapOverlay', () => {
  it.each(THEMES)('has a source for pins and routes, and layers in draw order, in the %s Theme', (theme) => {
    const spec = buildMapOverlay(itinerary({ 'day-1': [place('a', [-112.07, 33.45])] }), theme);
    expect(Object.keys(spec.sources).sort()).toEqual([ROUTE_LINES_SOURCE_ID, STOP_PINS_SOURCE_ID].sort());
    expect(spec.layers.map((l) => l.type)).toEqual(['line', 'line', 'symbol', 'circle', 'symbol', 'symbol']);
    const ids = spec.layers.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('survives the skeleton sanitizer unchanged in shape', () => {
    const spec = resolveMapOverlay(detoursMapOverlay, { theme: 'light', items: [] as ScoredItem<PlaceItem>[] });
    expect(spec.layers).toHaveLength(6);
    expect(Object.keys(spec.sources)).toHaveLength(2);
  });
});

describe('detoursMapOverlay and the itinerary store', () => {
  it('reads the published itinerary and notifies subscribers of changes', () => {
    const calls: number[] = [];
    // The overlay's `subscribe` also reports animation frames (pin-animation.ts), so it is a wrapper
    // around `subscribeItinerary` rather than the same function.
    expect(typeof detoursMapOverlay.subscribe).toBe('function');
    const unsubscribe = (detoursMapOverlay.subscribe ?? subscribeItinerary)(() => calls.push(1));

    const original = getPublishedItinerary();
    const next = itinerary({ 'day-1': [place('a', [-112.07, 33.45])] });
    publishItinerary(next);
    publishItinerary(next); // Same object: no notification.
    expect(calls).toHaveLength(1);
    const spec = detoursMapOverlay({ theme: 'night', items: [] });
    expect(spec.sources[STOP_PINS_SOURCE_ID]?.features).toHaveLength(1);

    unsubscribe();
    publishItinerary(original);
    expect(calls).toHaveLength(1);
    expect(detoursMapOverlay({ theme: 'night', items: [] }).sources[STOP_PINS_SOURCE_ID]?.features).toHaveLength(0);
  });
});
