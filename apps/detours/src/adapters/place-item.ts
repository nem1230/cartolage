import { distanceBetween } from '@cartolage/skeleton';
import type { LngLat, PaletteName } from '@cartolage/skeleton';

export type Category = 'food' | 'attractions';

/** Feature properties from the Places_Function or the demo file, plus values attached by the adapter. */
export interface PlaceProperties {
  /** osm_id string in demo mode, Tripadvisor location_id in live mode. */
  location_id: string;
  name: string;
  category: Category;
  /** 1-5, one decimal. */
  rating: number;
  num_reviews: number;
  /** [] = reviews fetched, none exist; null = unavailable. */
  review_dates: string[] | null;
  demo_data: boolean;
  web_url?: string;
  rating_image_url?: string;
  bayesian_rating?: number;
  recency_value?: number | null;
  /** Derived from `category` (food = 0, attractions = 1). Never read from Terra or OSM. */
  category_code?: 0 | 1;
}

export interface PlaceItem {
  /** String(feature.id). */
  id: string;
  name: string;
  category: Category;
  lngLat: LngLat;
  rating: number;
  numReviews: number;
  reviewDates: string[] | null;
  distanceMi: number;
  bayesianRating: number;
  recencyValue: number | null;
  demoData: boolean;
  webUrl?: string;
  ratingImageUrl?: string;
}

export const PHOENIX_CENTER: LngLat = [-112.074, 33.4484];

export const CATEGORY_LABEL: Record<Category, string> = { food: 'Food', attractions: 'Attraction' };
export const CATEGORY_CODE: Record<Category, 0 | 1> = { food: 0, attractions: 1 };
export const CATEGORY_PALETTE: PaletteName = 'viridis';

/** Raised when a feature lacks a property `toPlaceItem` needs. */
export class PlaceFeatureError extends Error {
  readonly property: string;
  constructor(property: string, featureId: unknown) {
    super(`Place feature ${String(featureId)} is missing required property "${property}"`);
    this.name = 'PlaceFeatureError';
    this.property = property;
  }
}

function isCategory(v: unknown): v is Category {
  return v === 'food' || v === 'attractions';
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

export function toPlaceItem(feature: GeoJSON.Feature): PlaceItem {
  const fid = feature.id;
  const p = (feature.properties ?? {}) as Partial<Record<keyof PlaceProperties, unknown>>;

  if (fid === undefined || fid === null) throw new PlaceFeatureError('id', fid);
  if (typeof p.name !== 'string') throw new PlaceFeatureError('name', fid);
  if (!isCategory(p.category)) throw new PlaceFeatureError('category', fid);
  if (!isFiniteNumber(p.rating)) throw new PlaceFeatureError('rating', fid);
  if (!isFiniteNumber(p.num_reviews)) throw new PlaceFeatureError('num_reviews', fid);
  if (p.review_dates !== null && !Array.isArray(p.review_dates)) {
    throw new PlaceFeatureError('review_dates', fid);
  }
  if (typeof p.demo_data !== 'boolean') throw new PlaceFeatureError('demo_data', fid);
  if (!isFiniteNumber(p.bayesian_rating)) throw new PlaceFeatureError('bayesian_rating', fid);
  if (p.recency_value !== null && !isFiniteNumber(p.recency_value)) {
    throw new PlaceFeatureError('recency_value', fid);
  }
  if (feature.geometry?.type !== 'Point') throw new PlaceFeatureError('geometry', fid);

  const [lng, lat] = feature.geometry.coordinates;
  if (!isFiniteNumber(lng) || !isFiniteNumber(lat)) throw new PlaceFeatureError('geometry', fid);
  const lngLat: LngLat = [lng, lat];

  const item: PlaceItem = {
    id: String(fid),
    name: p.name,
    category: p.category,
    lngLat,
    rating: p.rating,
    numReviews: p.num_reviews,
    reviewDates: p.review_dates as string[] | null,
    distanceMi: distanceBetween(PHOENIX_CENTER, lngLat, 'mi'),
    bayesianRating: p.bayesian_rating,
    recencyValue: p.recency_value as number | null,
    demoData: p.demo_data,
  };
  if (typeof p.web_url === 'string') item.webUrl = p.web_url;
  if (typeof p.rating_image_url === 'string') item.ratingImageUrl = p.rating_image_url;
  return item;
}

/** Display label: "<name> · Food" or "<name> · Attraction". `item.name` stays the bare name. */
export const placeLabel = (item: PlaceItem): string => `${item.name} · ${CATEGORY_LABEL[item.category]}`;
