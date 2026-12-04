import { describe, expect, it } from 'vitest';
import { resolvePanels, resolveSections, validateConfig } from '@cartolage/skeleton';
import type { ScoredItem } from '@cartolage/skeleton';
import { config, placesLayer } from './config';
import { PHOENIX_CENTER, placeLabel } from './adapters/place-item';
import type { PlaceItem } from './adapters/place-item';
import { DetoursControls } from './panels/DetoursControls';
import { ItineraryPanel } from './panels/ItineraryPanel';
import { LiveAttribution } from './panels/LiveAttribution';
import { PlacePanel } from './panels/PlacePanel';
import { PlaceRowAction } from './panels/PlaceRowAction';

const sample = (category: PlaceItem['category'], name: string): PlaceItem => ({
  id: '1',
  name,
  category,
  lngLat: [-112.07, 33.45],
  rating: 4,
  numReviews: 10,
  reviewDates: [],
  distanceMi: 1,
  bayesianRating: 4,
  recencyValue: null,
  demoData: true,
});

describe('detours config', () => {
  it('passes validateConfig', () => {
    expect(() => validateConfig(config)).not.toThrow();
  });

  it('opens on Phoenix_Center as [lng, lat] with a 3 mi radius (the live data limit)', () => {
    expect(PHOENIX_CENTER).toEqual([-112.074, 33.4484]);
    expect(config.initialCenter).toEqual([-112.074, 33.4484]);
    expect(config.initialArea).toEqual({
      kind: 'radius',
      center: [-112.074, 33.4484],
      radius: 3,
      unit: 'mi',
    });
  });

  it('has the demo banner text and the three day bucket labels', () => {
    expect(config.demoBannerText).toBe('Demo data: live Tripadvisor ratings unavailable.');
    expect(config.collection.bucketLabels).toEqual(['Day 1', 'Day 2', 'Day 3']);
  });

  it('wires controls and the place, itinerary, and attribution panels', () => {
    expect(config.controls).toBe(DetoursControls);
    // Panels are PanelSpecs now; resolvePanels gives the component of each.
    const panels = Object.fromEntries(resolvePanels(config).map((p) => [p.id, p.component]));
    expect(panels.place).toBe(PlacePanel);
    expect(panels.itinerary).toBe(ItineraryPanel);
    expect(panels.attribution).toBeTypeOf('function');
  });
  it('leads with Area and the itinerary, in sentence case, with the built-in Weights hidden', () => {
    const sections = resolveSections(config);
    expect(sections.map((s) => [s.cardId, s.title])).toEqual([
      ['controls', 'Area'],
      ['app-itinerary', 'Itinerary'],
      ['ranking', 'Places'],
      ['app-place', 'Selected place'],
      ['why', 'Why ranked'],
      ['app-attribution', 'Data credits'],
    ]);
    for (const s of sections) expect(s.title).toMatch(/^[A-Z][^A-Z]*$/);
    expect(sections.some((s) => s.id === 'weights')).toBe(false);
    expect(config.layout?.hide).toEqual(['weights']);
    expect(sections.filter((s) => s.defaultCollapsed).map((s) => s.id)).toEqual(['why']);
  });
  it('shows the Data credits card only when some item is live Tripadvisor data', () => {
    const credits = resolvePanels(config).find((p) => p.id === 'attribution');
    expect(credits?.component).toBe(LiveAttribution);
    const visible = credits?.visible;
    expect(visible).toBeTypeOf('function');
    const scored = (demoData: boolean, id: string): ScoredItem<PlaceItem> => ({
      item: { ...sample('food', `Sample ${id}`), id, demoData },
      id,
      score: 50,
      rank: 1,
      contributions: [],
    });
    expect(visible?.({ selected: null, items: [] })).toBe(false);
    expect(visible?.({ selected: null, items: [scored(true, 'a'), scored(true, 'b')] })).toBe(false);
    expect(visible?.({ selected: null, items: [scored(true, 'a'), scored(false, 'b')] })).toBe(true);
  });

  it('defines a categorical points layer on category_code whose source is the adapter id', () => {
    expect(config.layers).toEqual([placesLayer]);
    expect(placesLayer.type).toBe('points');
    expect(placesLayer.property).toBe('category_code');
    expect(placesLayer.categorical).toBe(true);
    expect(placesLayer.palette).toBeUndefined();
    expect(config.adapters.map((a) => a.id)).toContain(placesLayer.source);
  });

  it('clusters through zoom 9 so the default zoom (12) shows individual markers', () => {
    expect(placesLayer.cluster?.maxZoom).toBe(9);
    expect(placesLayer.cluster?.maxZoom).toBeLessThan(config.initialZoom ?? 10);
  });

  it('has one different icon for food (0) and attractions (1)', () => {
    const images = placesLayer.icon?.images ?? {};
    expect(placesLayer.icon?.property).toBe('category_code');
    expect(Object.keys(images).sort()).toEqual(['0', '1']);
    expect(images['0']?.svg).not.toBe(images['1']?.svg);
  });

  it('names the categories in the legend', () => {
    expect(placesLayer.legend.format?.(0)).toBe('Food');
    expect(placesLayer.legend.format?.(1)).toBe('Attraction');
  });

  it('shows the name and category only in the tooltip', () => {
    expect(config.getItemTooltip?.(sample('food', 'Test Cafe'))).toBe('Test Cafe · Food');
    expect(config.getItemTooltip?.(sample('attractions', 'Test Park'))).toBe('Test Park · Attraction');
  });

  it('labels items with the category text', () => {
    expect(config.getItemLabel).toBe(placeLabel);
    expect(config.getItemLabel?.(sample('food', 'Test Cafe'))).toBe('Test Cafe · Food');
    expect(config.getItemLabel?.(sample('attractions', 'Test Park'))).toBe('Test Park · Attraction');
  });

  it('adds places through the ranked-list row action', () => {
    expect(config.rowActions).toBe(PlaceRowAction);
  });
  it('has no geocoding or search field', () => {
    const keys = Object.keys(config).concat(Object.keys(config.panels ?? {}));
    for (const k of keys) expect(/geocod|search|destination/i.test(k)).toBe(false);
  });
});
