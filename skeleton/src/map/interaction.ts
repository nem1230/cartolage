import type { Point } from 'maplibre-gl';
import { pickFeatureId, pickTarget } from './pick';

/** Pointer position in canvas pixels (a MapLibre `Point`; tests pass `{ x, y }` objects). */
export type InteractionPoint = Point;

export interface InteractionEvent {
  point: InteractionPoint;
}

export interface InteractionFeature {
  id?: string | number | undefined;
  properties?: Record<string, unknown> | null | undefined;
}

/** The part of a MapLibre map that click and hover handling needs. */
export interface InteractionMap {
  on(type: string, listener: (event: InteractionEvent) => void): unknown;
  off(type: string, listener: (event: InteractionEvent) => void): unknown;
  getCanvas(): { style: { cursor: string } };
  getLayer(id: string): unknown;
  getLayoutProperty(layerId: string, name: string): unknown;
  queryRenderedFeatures(point: InteractionPoint, options: { layers: string[] }): InteractionFeature[];
}

export interface InteractionHandlers {
  /** Layer ids from `LayerRegistry.interactiveLayerIds()`. */
  interactiveLayerIds?: readonly string[] | undefined;
  onSelect?: ((featureId: string | number) => void) | undefined;
  /** Called on a click that hits no feature of a visible interactive layer. */
  onClear?: (() => void) | undefined;
  onHover?: ((featureId: string | number | null) => void) | undefined;
  /**
   * Called on every pointer move over a feature, with the feature id and the pointer in canvas
   * px (relative to the map's top-left corner). Lets a caller anchor a tooltip at the pointer.
   */
  onHoverMove?: ((featureId: string | number, point: { x: number; y: number }) => void) | undefined;
}

/**
 * Registers click, mousemove, mouseout and idle handlers on `map`. `getHandlers` is read at event
 * time, so callers can hand in the latest props without re-attaching. Returns a detach function.
 *
 * While the pointer is over the map, every `idle` event looks under it again. A pointer that has
 * not moved still gets its hover once the map settles: after tiles reload, after the camera moves,
 * or after a layer is added. Without this, a move that arrived while the map was busy would leave
 * the feature un-hovered until the next move.
 */
export function attachMapInteraction(
  map: InteractionMap,
  getHandlers: () => InteractionHandlers,
): () => void {
  const pick = (point: InteractionPoint): string | number | null =>
    pickFeatureId(map, point, getHandlers().interactiveLayerIds ?? []);

  let hovered: string | number | null = null;
  /**
   * Last pointer position over the map, or null when the pointer is outside it. Kept as the event's
   * own point (a MapLibre `Point`): `queryRenderedFeatures` needs that class, and given a plain
   * `{ x, y }` object it quietly queries the whole canvas.
   */
  let pointer: InteractionPoint | null = null;

  /** Applies the feature under `point` as the hovered one. Returns the id and whether it changed. */
  const syncHover = (point: InteractionPoint): { id: string | number | null; changed: boolean } => {
    const id = pick(point);
    const changed = id !== hovered;
    if (changed) {
      hovered = id;
      map.getCanvas().style.cursor = id !== null ? 'pointer' : '';
      getHandlers().onHover?.(id);
    }
    return { id, changed };
  };

  const onClick = (e: InteractionEvent): void => {
    const target = pickTarget(map, e.point, getHandlers().interactiveLayerIds ?? []);
    // A cluster click moves the camera (done by the layer registry) and leaves the selection alone.
    if (target !== null && target.kind === 'cluster') return;
    if (target !== null) getHandlers().onSelect?.(target.id);
    else getHandlers().onClear?.();
  };
  const onMove = (e: InteractionEvent): void => {
    pointer = e.point;
    const { id } = syncHover(e.point);
    if (id !== null) getHandlers().onHoverMove?.(id, { x: e.point.x, y: e.point.y });
  };
  const onIdle = (): void => {
    if (pointer === null) return;
    const { id, changed } = syncHover(pointer);
    // Anchor the tooltip once, when a stationary pointer gains a feature. Moves keep it following.
    if (changed && id !== null) getHandlers().onHoverMove?.(id, { x: pointer.x, y: pointer.y });
  };
  const onLeave = (): void => {
    pointer = null;
    map.getCanvas().style.cursor = '';
    if (hovered !== null) {
      hovered = null;
      getHandlers().onHover?.(null);
    }
  };

  map.on('click', onClick);
  map.on('mousemove', onMove);
  map.on('mouseout', onLeave);
  map.on('idle', onIdle);

  return () => {
    map.off('click', onClick);
    map.off('mousemove', onMove);
    map.off('mouseout', onLeave);
    map.off('idle', onIdle);
  };
}
