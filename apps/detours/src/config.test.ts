import { describe, expect, it } from 'vitest';
import { validateConfig } from '@cartolage/skeleton';
import { config, placesLayer } from './config';
import { CATEGORY_PALETTE, PHOENIX_CENTER, placeLabel } from './adapters/place-item';
import type { PlaceItem } from './adapters/place-item';
import { DetoursControls } from './panels/DetoursControls';
import { ItineraryPanel } from './panels/ItineraryPanel';
import { PlacePanel } from './panels/PlacePanel';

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

  it('opens on Phoenix_Center as [lng, lat] with a 25 mi radius', () => {
    expect(PHOENIX_CENTER).toEqual([-112.074, 33.4484]);
    expect(config.initialCenter).toEqual([-112.074, 33.4484]);
    expect(config.initialArea).toEqual({
      kind: 'radius',
      center: [-112.074, 33.4484],
      radius: 25,
      unit: 'mi',
    });
  });

  it('has the demo banner text and the three day bucket labels', () => {
    expect(config.demoBannerText).toBe('Demo data: live Tripadvisor ratings unavailable.');
    expect(config.collection.bucketLabels).toEqual(['Day 1', 'Day 2', 'Day 3']);
  });

  it('wires controls and the place, itinerary, and attribution panels', () => {
    expect(config.controls).toBe(DetoursControls);
    expect(config.panels?.place).toBe(PlacePanel);
    expect(config.panels?.itinerary).toBe(ItineraryPanel);
    expect(config.panels?.attribution).toBeTypeOf('function');
  });

  it('defines a two-class points layer on category_code whose source is the adapter id', () => {
    expect(config.layers).toEqual([placesLayer]);
    expect(placesLayer.type).toBe('points');
    expect((placesLayer as { property: string }).property).toBe('category_code');
    expect(placesLayer.palette).toBe(CATEGORY_PALETTE);
    expect(placesLayer.legend.classes).toBe(2);
    expect(config.adapters.map((a) => a.id)).toContain(placesLayer.source);
  });

  it('labels items with the category text', () => {
    expect(config.getItemLabel).toBe(placeLabel);
    expect(config.getItemLabel?.(sample('food', 'Test Cafe'))).toBe('Test Cafe · Food');
    expect(config.getItemLabel?.(sample('attractions', 'Test Park'))).toBe('Test Park · Attraction');
  });

  it('has no geocoding or search field', () => {
    const keys = Object.keys(config).concat(Object.keys(config.panels ?? {}));
    for (const k of keys) expect(/geocod|search|destination/i.test(k)).toBe(false);
  });
});
