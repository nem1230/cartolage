import type { RecommendationResult } from '../recommendation/recommend';

/** Feature properties written by the build script, plus values attached by the adapter. */
export type TractProperties = {
  /** Layer 1 OBJECTID as a string, e.g. "17". Display only; not a Census tract number. */
  tract_id: string;
  canopy_pct: number | null;
  income_per_capita: number | null;
  /** From the city 'minority' field (QMINORITY). */
  bipoc_pct: number | null;
  /** Single-family-residential share, clamped to [0, 100]. */
  sfr_share_pct: number | null;
  /** Relative 0-100 index, not an energy estimate. */
  solar_opportunity: number | null;
  priority_score?: number;
  recommendation_type?: RecommendationResult;
  recommendation_reason?: string;
};

export interface TractItem extends TractProperties {
  /** String(feature.id): the single id for ranking, Score_Map keys, selection, and CSV `id`. */
  id: string;
}

export function toTractItem(feature: GeoJSON.Feature): TractItem {
  const p = feature.properties as TractProperties;
  return { ...p, id: String(feature.id) };
}

/** Display label, never used as an id. */
export const tractLabel = (t: TractItem): string => `Tract area ${t.tract_id}`;
