import { useEffect, useMemo, useState } from 'react';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { createMapOverlayMounter, createMountScheduler, isStyleNotReadyError, resolveMapOverlay } from '../map/index';
import type { MapOverlayBuilder } from '../map/index';
import type { ScoredItem } from '../scoring/index';
import type { ShellTheme } from './store';

export interface MapOverlayColors {
  /** Replaces `currentColor` in overlay images. */
  color: string;
  /** Replaces `var(--cl-ornament-accent, ...)` in overlay images. */
  accentColor: string;
}

/**
 * Mounts the app's map overlay (if it has one) below the basemap labels, above the data layers.
 * It follows `items` and `theme`, and is mounted again after every style load. Call it after the
 * effect that mounts the data layers, so the overlay is added on top of them.
 */
export function useMapOverlay<F>(
  map: MapLibreMap | null,
  builder: MapOverlayBuilder<F> | undefined,
  theme: ShellTheme,
  items: ScoredItem<F>[],
  colors: MapOverlayColors,
): void {
  const mounter = useMemo(() => createMapOverlayMounter(), []);
  // Bumped when the builder reports a change in state it reads from outside the shell.
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (typeof builder?.subscribe !== 'function') return;
    try {
      const unsubscribe = builder.subscribe(() => setVersion((v) => v + 1));
      return typeof unsubscribe === 'function' ? unsubscribe : undefined;
    } catch {
      return undefined;
    }
  }, [builder]);
  const spec = useMemo(
    () => (builder === undefined ? null : resolveMapOverlay(builder, { theme, items })),
    // `version` is not read in the callback; it forces a rebuild when the builder's own state changes.
    [builder, theme, items, version],
  );
  const { color, accentColor } = colors;

  useEffect(() => {
    if (map === null || spec === null) return;
    const scheduler = createMountScheduler(map, () => {
      try {
        return mounter.mount(map, spec, { color, accentColor });
      } catch (e) {
        if (isStyleNotReadyError(e)) return false;
        throw e;
      }
    });
    scheduler.run();
    return () => {
      scheduler.dispose();
    };
  }, [map, mounter, spec, color, accentColor]);

  // Leaving the map (or unmounting) removes what the overlay added.
  useEffect(() => {
    if (map === null) return;
    return () => {
      mounter.clear(map);
    };
  }, [map, mounter]);
}
