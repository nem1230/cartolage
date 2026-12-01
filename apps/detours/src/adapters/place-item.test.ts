import { describe, expect, it } from 'vitest';
import {
  CATEGORY_CODE,
  CATEGORY_LABEL,
  CATEGORY_PALETTE,
  PHOENIX_CENTER,
  PlaceFeatureError,
  placeLabel,
  toPlaceItem,
} from './place-item';
import type { Category } from './place-item';

function feature(
  over: Record<string, unknown> = {},
  coords: [number, number] = [-112.074, 33.4484],
  id = 7,
): GeoJSON.Feature {
  const f: GeoJSON.Feature = {
    type: 'Feature',
    id,
    geometry: { type: 'Point', coordinates: coords },
    properties: {
      location_id: 'sample-1',
      name: 'Sample Cafe',
      category: 'food',
      rating: 4.2,
      num_reviews: 12,
      review_dates: ['2026-01-01'],
      demo_data: true,
      bayesian_rating: 4.0,
      recency_value: 0.5,
      ...over,
    },
  };
  return f;
}

describe('toPlaceItem', () => {
  it('maps id and fields', () => {
    const item = toPlaceItem(feature());
    expect(item.id).toBe('7');
    expect(item.name).toBe('Sample Cafe');
    expect(item.numReviews).toBe(12);
    expect(item.bayesianRating).toBe(4.0);
    expect(item.recencyValue).toBe(0.5);
    expect(item.demoData).toBe(true);
    expect(item.lngLat).toEqual([-112.074, 33.4484]);
  });

  it('computes haversine distance in miles from Phoenix center', () => {
    expect(PHOENIX_CENTER).toEqual([-112.074, 33.4484]);
    expect(toPlaceItem(feature()).distanceMi).toBeCloseTo(0, 6);
    // One degree of latitude due north is about 69.1 mi on a spherical Earth.
    const north = toPlaceItem(feature({}, [-112.074, 34.4484]));
    expect(north.distanceMi).toBeGreaterThan(68.8);
    expect(north.distanceMi).toBeLessThan(69.4);
  });

  it('throws a typed error naming a missing property', () => {
    expect(() => toPlaceItem(feature({ name: undefined }))).toThrow(PlaceFeatureError);
    try {
      toPlaceItem(feature({ rating: undefined }));
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(PlaceFeatureError);
      expect((e as PlaceFeatureError).property).toBe('rating');
    }
    const noId = feature();
    delete noId.id;
    expect(() => toPlaceItem(noId)).toThrow(/"id"/);
  });
});

describe('category constants and label', () => {
  it('exposes label, code, and palette values', () => {
    expect(CATEGORY_LABEL).toEqual({ food: 'Food', attractions: 'Attraction' });
    expect(CATEGORY_CODE).toEqual({ food: 0, attractions: 1 });
    expect(CATEGORY_PALETTE).toBe('viridis');
  });

  it('placeLabel appends the category label and leaves name bare', () => {
    const cats: Category[] = ['food', 'attractions'];
    const expected = ['Sample Spot · Food', 'Sample Spot · Attraction'];
    cats.forEach((category, i) => {
      const item = toPlaceItem(feature({ category, name: 'Sample Spot' }));
      expect(placeLabel(item)).toBe(expected[i]);
      expect(item.name).toBe('Sample Spot');
    });
  });
});
