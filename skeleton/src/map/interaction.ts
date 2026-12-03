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
 * Registers click, mousemove and mouseout handlers on `map`. `getHandlers` is read at event
 * time, so callers can hand in the latest props without re-attaching. Returns a detach function.
 */
export function attachMapInteraction(
  map: InteractionMap,
  getHandlers: () => InteractionHandlers,
): () => void {
  const pick = (e: InteractionEvent): string | number | null =>
    pickFeatureId(map, e.point, getHandlers().interactiveLayerIds ?? []);

  let hovered: string | number | null = null;
  const onClick = (e: InteractionEvent): void => {
    const target = pickTarget(map, e.point, getHandlers().interactiveLayerIds ?? []);
    // A cluster click moves the camera (done by the layer registry) and leaves the selection alone.
    if (target !== null && target.kind === 'cluster') return;
    if (target !== null) getHandlers().onSelect?.(target.id);
    else getHandlers().onClear?.();
  };
  const onMove = (e: InteractionEvent): void => {
    const id = pick(e);
    if (id !== hovered) {
      hovered = id;
      map.getCanvas().style.cursor = id !== null ? 'pointer' : '';
      getHandlers().onHover?.(id);
    }
    if (id !== null) getHandlers().onHoverMove?.(id, { x: e.point.x, y: e.point.y });
  };
  const onLeave = (): void => {
    map.getCanvas().style.cursor = '';
    if (hovered !== null) {
      hovered = null;
      getHandlers().onHover?.(null);
    }
  };

  map.on('click', onClick);
  map.on('mousemove', onMove);
  map.on('mouseout', onLeave);

  return () => {
    map.off('click', onClick);
    map.off('mousemove', onMove);
    map.off('mouseout', onLeave);
  };
}
