import type { AreaQuery } from '../area/index';

export type DataMode = 'live' | 'demo';

export interface FallbackSource<P> {
  id: string;
  /** Default 'demo'. */
  dataMode?: DataMode;
  load(opts?: { signal?: AbortSignal }): Promise<GeoJSON.FeatureCollection<GeoJSON.Geometry, P>>;
}

export interface DataAdapter<P extends Record<string, unknown> = Record<string, unknown>> {
  id: string;
  label: string;
  attribution: string;
  license?: string;
  /** Applies to the fixture path. Default 'demo'. */
  dataMode?: DataMode;
  fetch?(
    area: AreaQuery,
    opts?: { signal?: AbortSignal },
  ): Promise<GeoJSON.FeatureCollection<GeoJSON.Geometry, P>>;
  fixture?(): Promise<GeoJSON.FeatureCollection<GeoJSON.Geometry, P>>;
  fallback?: FallbackSource<P>;
  /** Timeout for fetch in milliseconds. Default 8000. */
  timeoutMs?: number;
}

export interface LoadResult<P> {
  adapterId: string;
  data: GeoJSON.FeatureCollection<GeoJSON.Geometry, P>;
  dataMode: DataMode;
  source: 'live' | 'fixture' | 'fallback';
}
