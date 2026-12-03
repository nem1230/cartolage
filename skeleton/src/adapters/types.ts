import type { AreaQuery } from '../area/index';

export type DataMode = 'live' | 'demo';

export interface FallbackSource<P> {
  id: string;
  /** Default 'demo'. */
  dataMode?: DataMode;
  /**
   * Banner text while this fallback's data is shown, in place of the default for its mode (for
   * example the app's `demoBannerText`). A function is read after each successful fallback load,
   * so the text can depend on why the fallback ran. Return `undefined` to keep the default.
   */
  dataLabel?: string | (() => string | undefined);
  load(opts?: { signal?: AbortSignal }): Promise<GeoJSON.FeatureCollection<GeoJSON.Geometry, P>>;
}

export interface DataAdapter<P extends Record<string, unknown> = Record<string, unknown>> {
  id: string;
  label: string;
  attribution: string;
  license?: string;
  /** Applies to the fixture path. Default 'demo'. */
  dataMode?: DataMode;
  /**
   * Text for the data-mode banner while this adapter's data is shown, in place of the default
   * ("Live data" in live mode). Use it when the default overstates or misdescribes the data, for
   * example a prebuilt snapshot that the app declares as `dataMode: 'live'` because it is real data.
   * A function is read after each successful load, so the text can depend on what was loaded.
   * Return `undefined` to keep the default. Does not change the data mode.
   */
  dataLabel?: string | (() => string | undefined);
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
  /** The adapter's `dataLabel`, resolved after this load. Absent when the adapter declares none. */
  dataLabel?: string;
  source: 'live' | 'fixture' | 'fallback';
}
