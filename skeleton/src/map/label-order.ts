import type { LayerSpecification, Map as MapLibreMap } from 'maplibre-gl';

/**
 * Layer order, bottom to top:
 *  1. basemap layers below the first basemap label
 *  2. fill layers (`addBelowLabels`)
 *  3. basemap labels
 *  4. "data-top" tier: points, icons, clusters, the area outline (`addDataTop`)
 *  5. "overlay" tier: layers an app supplies through its map overlay (`addOverlayTop`)
 *  6. hover layers, then selection layers (`raiseSelectionLayers`)
 * With no data-top or overlay layers (fills only) hover and selection stay below the first label.
 */

/**
 * Metadata key that marks a symbol layer as data (icons, labels, cluster counts). Such layers are
 * not basemap labels, so `firstLabelLayerId` skips them and `addBelowLabels` keeps fills below the
 * basemap labels.
 */
export const DATA_LAYER_METADATA_KEY = 'cl:data-layer';

/** Metadata key that records which top tier a layer was added to. */
export const TIER_METADATA_KEY = 'cl:tier';

/** The tiers that draw above every basemap layer. */
export type LayerTier = 'data-top' | 'overlay';

/** Id of the area outline layer. It is a data-top layer that does not by itself raise hover/selection. */
export const AREA_OUTLINE_LAYER_ID = 'cl-area-outline';
/** Id prefix shared by the hover layers. */
export const HOVER_LAYER_PREFIX = 'cl-hover-';
/** Id prefix shared by every Selection_Outline layer. */
export const SELECTION_LAYER_PREFIX = 'cl-selected-';

function metadataOf(layer: LayerSpecification): Record<string, unknown> | undefined {
  const metadata = (layer as { metadata?: unknown }).metadata;
  return typeof metadata === 'object' && metadata !== null ? (metadata as Record<string, unknown>) : undefined;
}

function isDataLayer(layer: LayerSpecification): boolean {
  const metadata = metadataOf(layer);
  return metadata !== undefined && DATA_LAYER_METADATA_KEY in metadata;
}

function tierOf(layer: LayerSpecification): LayerTier | undefined {
  const tier = metadataOf(layer)?.[TIER_METADATA_KEY];
  return tier === 'data-top' || tier === 'overlay' ? tier : undefined;
}

const isHighlightLayer = (id: string): boolean =>
  id.startsWith(HOVER_LAYER_PREFIX) || id.startsWith(SELECTION_LAYER_PREFIX);

/** The style's layers, or `undefined` when the style is not readable yet. Never throws. */
function styleLayers(map: MapLibreMap): LayerSpecification[] | undefined {
  try {
    const layers = map.getStyle()?.layers;
    return Array.isArray(layers) ? layers : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Id of the first style layer of type `symbol` (a label layer), or `undefined` when the
 * style has none or is not readable yet. Never throws.
 */
export function firstLabelLayerId(map: MapLibreMap): string | undefined {
  return styleLayers(map)?.find((layer) => layer.type === 'symbol' && !isDataLayer(layer))?.id;
}

/**
 * Adds `spec` directly below the first label layer so fills never hide basemap labels.
 * With no label layer the spec goes on top of the stack.
 */
export function addBelowLabels(map: MapLibreMap, spec: LayerSpecification): void {
  map.addLayer(spec, firstLabelLayerId(map));
}

/** Copy of `spec` with the tier recorded; a symbol layer also carries the data-layer marker. */
function withTier(spec: LayerSpecification, tier: LayerTier): LayerSpecification {
  return {
    ...spec,
    metadata: {
      ...metadataOf(spec),
      [TIER_METADATA_KEY]: tier,
      ...(spec.type === 'symbol' ? { [DATA_LAYER_METADATA_KEY]: true } : {}),
    },
  } as LayerSpecification;
}

/**
 * True when the stack holds a layer that makes hover and selection draw at the very top: any
 * overlay layer, or any data-top layer other than the area outline.
 */
export function hasTopTierLayers(map: MapLibreMap): boolean {
  const layers = styleLayers(map);
  if (layers === undefined) return false;
  return layers.some((layer) => {
    const tier = tierOf(layer);
    return tier === 'overlay' || (tier === 'data-top' && layer.id !== AREA_OUTLINE_LAYER_ID);
  });
}

/**
 * Where a new data-top layer goes: just below the first overlay layer or highlight (hover or
 * selection) layer, so layers added later (an icon layer after its images are drawn) still sit
 * under routes, pins and highlights. `undefined` means the top of the stack. Highlight layers that
 * sit below the first basemap label (fills-only apps) are not an anchor.
 */
export function dataTopAnchorId(map: MapLibreMap): string | undefined {
  const layers = styleLayers(map);
  if (layers === undefined) return undefined;
  const firstLabel = layers.findIndex((layer) => layer.type === 'symbol' && !isDataLayer(layer));
  const anchor = layers.find(
    (layer, index) =>
      tierOf(layer) === 'overlay' || (isHighlightLayer(layer.id) && (firstLabel === -1 || index > firstLabel)),
  );
  return anchor?.id;
}

/**
 * Adds `spec` to the data-top tier: above every basemap layer (roads and labels included), in
 * creation order, below overlay, hover and selection layers.
 */
export function addDataTop(map: MapLibreMap, spec: LayerSpecification): void {
  map.addLayer(withTier(spec, 'data-top'), dataTopAnchorId(map));
}

/** Moves an existing data-top layer to the top of the data-top tier. */
export function moveToDataTop(map: MapLibreMap, id: string): void {
  map.moveLayer(id, dataTopAnchorId(map));
}

/**
 * Adds `spec` to the overlay tier: on top of the stack, so overlay layers keep the order they are
 * added in and sit above every data-top layer. Callers raise hover and selection layers afterwards.
 */
export function addOverlayTop(map: MapLibreMap, spec: LayerSpecification): void {
  map.addLayer(withTier(spec, 'overlay'));
}
