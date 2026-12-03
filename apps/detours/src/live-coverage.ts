import { areaOutline, resolveThemeTokens } from '@cartolage/skeleton';
import type { LngLat, MapOverlaySpec, ShellTheme } from '@cartolage/skeleton';
import { THEME_BY_MODE } from './theme-override';

/**
 * The circle the live Tripadvisor search actually covered, when the Places_Function capped the
 * requested radius (header `X-Radius-Clamped: true`). `null` when nothing was capped, and in demo
 * mode. Module state with a subscribe function, like `itinerary-store.ts`.
 */
export interface LiveCoverage {
  center: LngLat;
  radiusMi: number;
}

let current: LiveCoverage | null = null;
const listeners = new Set<() => void>();

export function getLiveCoverage(): LiveCoverage | null {
  return current;
}

/** Replaces the coverage and tells subscribers when it changed. */
export function setLiveCoverage(next: LiveCoverage | null): void {
  const same =
    next === current ||
    (next !== null &&
      current !== null &&
      next.radiusMi === current.radiusMi &&
      next.center[0] === current.center[0] &&
      next.center[1] === current.center[1]);
  if (same) return;
  current = next;
  for (const listener of [...listeners]) listener();
}

export function subscribeLiveCoverage(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Reads the coverage from a Places_Function response: a capped radius gives the smaller circle,
 * anything else (not capped, headers missing or malformed) gives `null`.
 */
export function coverageFromHeaders(headers: Headers, center: LngLat): LiveCoverage | null {
  if (headers.get('X-Radius-Clamped') !== 'true') return null;
  const radiusMi = Number(headers.get('X-Live-Radius-Mi'));
  if (!Number.isFinite(radiusMi) || radiusMi <= 0) return null;
  return { center, radiusMi };
}

/** The note shown next to the live data label while the search radius is capped. */
export function liveCoverageNote(coverage: LiveCoverage): string {
  return `Live Tripadvisor results cover ${coverage.radiusMi} mi around the center (Tripadvisor limit)`;
}

/** Banner text in live mode: "Live data", plus the note when the radius was capped. */
export function liveDataLabel(coverage: LiveCoverage | null): string | undefined {
  return coverage === null ? undefined : `Live data. ${liveCoverageNote(coverage)}`;
}

export const LIVE_COVERAGE_SOURCE_ID = 'detours-live-coverage';
export const LIVE_COVERAGE_LAYER_ID = 'detours-live-coverage-line';

/**
 * Adds a thin dashed outline of `coverage` under the rest of `spec`, in the Theme's muted text
 * color. Without coverage (or if the circle cannot be built) `spec` is returned unchanged.
 */
export function withLiveCoverage(
  spec: MapOverlaySpec,
  coverage: LiveCoverage | null,
  theme: ShellTheme,
): MapOverlaySpec {
  if (coverage === null) return spec;
  const outline = areaOutline({ kind: 'radius', center: coverage.center, radius: coverage.radiusMi, unit: 'mi' });
  if (outline === null) return spec;
  const tokens = resolveThemeTokens(theme, { themeByMode: THEME_BY_MODE });
  return {
    ...spec,
    sources: {
      ...spec.sources,
      [LIVE_COVERAGE_SOURCE_ID]: { type: 'FeatureCollection', features: [outline] },
    },
    layers: [
      {
        id: LIVE_COVERAGE_LAYER_ID,
        type: 'line',
        source: LIVE_COVERAGE_SOURCE_ID,
        paint: {
          'line-color': tokens.color.textMuted,
          'line-width': 1.5,
          'line-dasharray': [2, 2],
          'line-opacity': 0.8,
        },
      },
      ...spec.layers,
    ],
  };
}
