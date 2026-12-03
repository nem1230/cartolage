import type { Map as MapLibreMap } from 'maplibre-gl';
import { ORNAMENT_ACCENT_VAR } from '../ui/ornament/types';
import type { OrnamentRole, OrnamentSets } from '../ui/ornament/types';
import { isUsableSvg, resolveOrnaments } from '../ui/ornament/resolve';

/** Map ornaments are drawn at twice the CSS size so they stay sharp on high-density screens. */
export const ORNAMENT_PIXEL_RATIO = 2;

/** CSS pixel size used when an asset does not declare `mapSize`. */
export const DEFAULT_ORNAMENT_SIZE: Readonly<{ width: number; height: number }> = { width: 24, height: 24 };

/** The ornament roles that are drawn by the map instead of the DOM. */
export const MAP_ORNAMENT_ROLES = ['connectorPattern', 'clusterMarker', 'noDataHatch'] as const satisfies readonly OrnamentRole[];
export type MapOrnamentRole = (typeof MAP_ORNAMENT_ROLES)[number];

/** Image id for a map ornament. Includes the theme, so ids from two themes never collide. */
export function ornamentImageId(theme: 'light' | 'night', role: OrnamentRole): string {
  return `cl-ornament-${theme}-${role}`;
}

export interface OrnamentSize {
  width: number;
  height: number;
}

/** What `rasterizeOrnament` needs from the browser. Replaceable so tests can run without a DOM. */
export interface RasterEnvironment {
  /** Loads `src` (a data URL) as a drawable image. Rejects when the image cannot be decoded. */
  loadImage(src: string): Promise<CanvasImageSource>;
  /** Creates a 2D canvas of the given pixel size, or throws when none is available. */
  createCanvas(width: number, height: number): {
    getContext(kind: '2d'): CanvasRenderingContext2D | null;
  };
}

export interface RasterOptions {
  /** Color that replaces `currentColor`. Default `#000000`. */
  color?: string;
  /** Color that replaces `var(--cl-ornament-accent, ...)`. Defaults to `color`. */
  accentColor?: string;
  env?: RasterEnvironment;
}

const COLOR_PATTERN = /^[#a-zA-Z0-9(),.%\s/-]+$/;

function checkColor(value: string, name: string): string {
  if (!COLOR_PATTERN.test(value)) throw new Error(`Ornament ${name} is not a plain CSS color`);
  return value;
}

/**
 * An SVG used as an image cannot read CSS custom properties or inherit `currentColor`, so both
 * are replaced by concrete colors before the SVG is drawn.
 */
export function resolveSvgColors(svg: string, color: string, accentColor: string = color): string {
  const accentVar = new RegExp(`var\\(\\s*${ORNAMENT_ACCENT_VAR}\\s*(?:,[^)]*)?\\)`, 'gi');
  return svg.replace(accentVar, accentColor).replace(/currentColor/gi, color);
}

/** Sets `xmlns`, `width` and `height` on the root tag; SVG-as-image needs them in every browser. */
function sizeSvg(svg: string, widthPx: number, heightPx: number): string {
  return svg.trim().replace(/^<svg\b([^>]*)>/i, (_match, attrs: string) => {
    const kept = attrs
      .replace(/\s(?:width|height)\s*=\s*("[^"]*"|'[^']*')/gi, '')
      .replace(/\sxmlns\s*=\s*("[^"]*"|'[^']*')/gi, '');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${widthPx}" height="${heightPx}"${kept}>`;
  });
}

function validateSize(size: OrnamentSize, pixelRatio: number): void {
  const ok = (n: number): boolean => Number.isFinite(n) && n > 0;
  if (!ok(size.width) || !ok(size.height) || !ok(pixelRatio)) {
    throw new Error('Ornament size and pixel ratio must be positive numbers');
  }
}

const browserEnvironment: RasterEnvironment = {
  loadImage(src) {
    return new Promise<CanvasImageSource>((resolve, reject) => {
      if (typeof Image === 'undefined') {
        reject(new Error('Image is not available in this environment'));
        return;
      }
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Ornament SVG could not be decoded'));
      img.src = src;
    });
  },
  createCanvas(width, height) {
    if (typeof document === 'undefined') throw new Error('Canvas is not available in this environment');
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  },
};

/**
 * Draws `svg` to a canvas of `size * pixelRatio` pixels and returns its pixels.
 * Rejects (never throws synchronously) on bad input, a decode failure, or a missing canvas.
 */
export async function rasterizeOrnament(
  svg: string,
  size: OrnamentSize,
  pixelRatio: number = ORNAMENT_PIXEL_RATIO,
  options: RasterOptions = {},
): Promise<ImageData> {
  validateSize(size, pixelRatio);
  if (!isUsableSvg(svg)) throw new Error('Ornament SVG is not usable');
  const env = options.env ?? browserEnvironment;
  const color = checkColor(options.color ?? '#000000', 'color');
  const accent = checkColor(options.accentColor ?? color, 'accent color');
  const widthPx = Math.max(1, Math.round(size.width * pixelRatio));
  const heightPx = Math.max(1, Math.round(size.height * pixelRatio));

  const markup = sizeSvg(resolveSvgColors(svg, color, accent), widthPx, heightPx);
  const image = await env.loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`);
  const context = env.createCanvas(widthPx, heightPx).getContext('2d');
  if (context === null) throw new Error('2D canvas is not available');
  context.drawImage(image, 0, 0, widthPx, heightPx);
  return context.getImageData(0, 0, widthPx, heightPx);
}

export interface OrnamentImageItem {
  id: string;
  svg: string;
  size: OrnamentSize;
}

export interface MapOrnamentRegistrar {
  /**
   * Rasterizes each item and registers it with `map.addImage(id, data, { pixelRatio })`.
   * An id the map already has is skipped. Every item is tried; if any failed, the returned
   * promise rejects with the first error after the others have been registered, so the caller
   * can leave the affected layer in its plain style.
   * Work that finishes after `release(map)` is dropped, so a stale theme never lands on the map.
   */
  ensure(map: MapLibreMap, items: readonly OrnamentImageItem[], options?: RasterOptions): Promise<void>;
  /** Removes every image this registrar added to `map` and cancels pending `ensure` work. */
  release(map: MapLibreMap): void;
}

type ImageMap = Pick<MapLibreMap, 'addImage' | 'hasImage' | 'removeImage'>;

interface MapRecord {
  ids: Set<string>;
  generation: number;
}

export function createMapOrnamentRegistrar(): MapOrnamentRegistrar {
  const records = new WeakMap<object, MapRecord>();
  const recordFor = (map: object): MapRecord => {
    let record = records.get(map);
    if (record === undefined) {
      record = { ids: new Set(), generation: 0 };
      records.set(map, record);
    }
    return record;
  };

  return {
    async ensure(map, items, options = {}) {
      const target = map as ImageMap;
      const record = recordFor(map);
      const generation = record.generation;
      let firstError: unknown;
      await Promise.all(
        items.map(async (item) => {
          try {
            if (target.hasImage(item.id)) return;
            const data = await rasterizeOrnament(item.svg, item.size, ORNAMENT_PIXEL_RATIO, options);
            // A release (theme switch, unmount) happened while rasterizing: drop the result.
            if (record.generation !== generation || target.hasImage(item.id)) return;
            target.addImage(item.id, data, { pixelRatio: ORNAMENT_PIXEL_RATIO });
            record.ids.add(item.id);
          } catch (error) {
            firstError ??= error;
          }
        }),
      );
      if (firstError !== undefined) {
        throw firstError instanceof Error ? firstError : new Error('Ornament registration failed');
      }
    },

    release(map) {
      const target = map as ImageMap;
      const record = recordFor(map);
      record.generation += 1;
      for (const id of record.ids) {
        try {
          if (target.hasImage(id)) target.removeImage(id);
        } catch {
          // The style may already be gone; nothing is left to remove.
        }
      }
      record.ids.clear();
    },
  };
}

/** Image items for the map-drawn roles of `theme`, with app overrides applied. */
export function mapOrnamentItems(
  theme: 'light' | 'night',
  overrides?: Partial<OrnamentSets>,
): OrnamentImageItem[] {
  const resolved = resolveOrnaments(theme, overrides);
  return MAP_ORNAMENT_ROLES.map((role) => ({
    id: ornamentImageId(theme, role),
    svg: resolved[role].svg,
    size: resolved[role].mapSize ?? DEFAULT_ORNAMENT_SIZE,
  }));
}

export interface MapOrnamentSource {
  theme: 'light' | 'night';
  /** Replaces `currentColor` in the ornaments. */
  color: string;
  /** Replaces `var(--cl-ornament-accent, ...)`. */
  accentColor: string;
  ornaments?: Partial<OrnamentSets>;
  env?: RasterEnvironment;
}

type StyleLoadMap = Pick<MapLibreMap, 'on' | 'off' | 'addImage' | 'hasImage' | 'removeImage'>;

/**
 * On every `style.load`, removes the previous theme's ornament images and registers the current
 * theme's. `getSource` is read at event time, so a theme switch picks up the new theme.
 * A failure is swallowed: layers that use these images keep their plain style, and no error is shown.
 * Returns a detach function that also removes the images.
 */
export function attachMapOrnaments(
  map: StyleLoadMap,
  getSource: () => MapOrnamentSource,
  registrar: MapOrnamentRegistrar = createMapOrnamentRegistrar(),
): () => void {
  const asMap = map as MapLibreMap;
  const onStyleLoad = (): void => {
    try {
      registrar.release(asMap);
      const source = getSource();
      const options: RasterOptions = { color: source.color, accentColor: source.accentColor };
      if (source.env !== undefined) options.env = source.env;
      registrar.ensure(asMap, mapOrnamentItems(source.theme, source.ornaments), options).catch(() => {
        // Plain fallback: no user-facing error (Req 24.8).
      });
    } catch {
      // Same: never let an ornament problem reach the map or the user.
    }
  };
  map.on('style.load', onStyleLoad);
  return () => {
    map.off('style.load', onStyleLoad);
    try {
      registrar.release(asMap);
    } catch {
      // Map already removed.
    }
  };
}
