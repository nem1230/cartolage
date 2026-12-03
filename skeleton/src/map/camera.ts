import type { Map as MapLibreMap } from 'maplibre-gl';

/** Screen area, in CSS px, that panels cover on each side of the map. */
export interface CameraPadding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/**
 * The part of the shell layout the camera needs. Structurally compatible with the shell's
 * layout state (`mode`, `sheetHeight`, `reducedMotion`); `reducedMotion` is passed separately
 * to `moveCameraToFeature`.
 */
export interface CameraLayout {
  mode: 'cards' | 'sheet';
  sheetHeight: 'peek' | 'half' | 'full';
}

/** Width of the floating Card stack (27rem at the 16px root) at viewports of 768 CSS px and wider. */
export const CARD_STACK_WIDTH_PX = 432;
/** Height of the Bottom_Sheet at `peek` (5rem). */
export const SHEET_PEEK_HEIGHT_PX = 80;
/** Space kept clear at the bottom of the map for attribution (spacing token `2xl`). */
export const MAP_EDGE_CLEARANCE_PX = 32;
/** Camera move length for ranked-list selections: the `slow` motion token. */
export const CAMERA_DURATION_MS = 600;
/** The sheet never claims more than this share of the viewport height as padding. */
const MAX_SHEET_PADDING_SHARE = 0.75;
const FALLBACK_VIEWPORT_HEIGHT_PX = 800;
const FIT_MAX_ZOOM = 15;

function currentViewportHeightPx(): number {
  const h = (globalThis as { innerHeight?: unknown }).innerHeight;
  return typeof h === 'number' && Number.isFinite(h) && h > 0 ? h : FALLBACK_VIEWPORT_HEIGHT_PX;
}

/**
 * Padding equal to the screen area covered by open Cards (left stack) or by the
 * Bottom_Sheet at its current height. `viewportHeightPx` defaults to `window.innerHeight`.
 */
export function cameraPaddingForLayout(
  layout: CameraLayout,
  viewportHeightPx: number = currentViewportHeightPx(),
): CameraPadding {
  if (layout.mode === 'cards') {
    return { top: 0, right: 0, bottom: MAP_EDGE_CLEARANCE_PX, left: CARD_STACK_WIDTH_PX };
  }
  const vh = Number.isFinite(viewportHeightPx) && viewportHeightPx > 0 ? viewportHeightPx : FALLBACK_VIEWPORT_HEIGHT_PX;
  const sheet =
    layout.sheetHeight === 'peek'
      ? SHEET_PEEK_HEIGHT_PX
      : layout.sheetHeight === 'half'
        ? vh / 2
        : vh - MAP_EDGE_CLEARANCE_PX;
  // `full` is negative for viewports shorter than the edge clearance; MapLibre rejects negative padding.
  const bottom = Math.round(Math.max(0, Math.min(sheet, vh * MAX_SHEET_PADDING_SHARE)));
  return { top: 0, right: 0, bottom, left: 0 };
}

type Position = [lng: number, lat: number];

function isValidPosition(p: unknown): p is Position {
  if (!Array.isArray(p) || p.length < 2) return false;
  const [lng, lat] = p as unknown[];
  return (
    typeof lng === 'number' && typeof lat === 'number' &&
    Number.isFinite(lng) && Number.isFinite(lat) &&
    lng >= -180 && lng <= 180 && lat >= -90 && lat <= 90
  );
}

function collectPositions(node: unknown, out: Position[], depth = 0): void {
  if (depth > 8 || !Array.isArray(node)) return;
  if (typeof node[0] === 'number') {
    if (isValidPosition(node)) out.push([node[0], node[1] as number]);
    return;
  }
  for (const child of node) collectPositions(child, out, depth + 1);
}

function geometryPositions(geometry: unknown, out: Position[], depth = 0): void {
  if (depth > 4 || typeof geometry !== 'object' || geometry === null) return;
  const g = geometry as { type?: unknown; coordinates?: unknown; geometries?: unknown };
  if (g.type === 'GeometryCollection') {
    if (Array.isArray(g.geometries)) for (const sub of g.geometries) geometryPositions(sub, out, depth + 1);
    return;
  }
  collectPositions(g.coordinates, out);
}

/**
 * Moves the camera to a feature: `fitBounds` for polygons and lines, `easeTo` for points.
 * The move lasts 600 ms, or 0 ms under Reduced_Motion. Padding keeps the feature clear of
 * open Cards or the sheet. Empty, missing, or invalid geometry is ignored; this never throws.
 */
export function moveCameraToFeature(
  map: MapLibreMap,
  feature: GeoJSON.Feature,
  opts: { padding: CameraPadding; reducedMotion: boolean },
): void {
  try {
    const positions: Position[] = [];
    geometryPositions((feature as { geometry?: unknown } | null | undefined)?.geometry, positions);
    const first = positions[0];
    if (first === undefined) return;

    let minLng = first[0];
    let maxLng = first[0];
    let minLat = first[1];
    let maxLat = first[1];
    for (const [lng, lat] of positions) {
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }

    const duration = opts.reducedMotion ? 0 : CAMERA_DURATION_MS;
    const padding = { ...opts.padding };

    // A single location (point, or any geometry that collapses to one) has no extent to fit.
    if (minLng === maxLng && minLat === maxLat) {
      map.easeTo({ center: [minLng, minLat], padding, duration });
      return;
    }
    map.fitBounds(
      [
        [minLng, minLat],
        [maxLng, maxLat],
      ],
      { padding, duration, maxZoom: FIT_MAX_ZOOM },
    );
  } catch {
    // A camera move is a nicety; a failing map or odd geometry must not break selection.
  }
}
