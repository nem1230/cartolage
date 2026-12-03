import type { ExpressionSpecification } from 'maplibre-gl';
import { ornamentImageId } from '../map/raster';

export { DATA_LAYER_METADATA_KEY } from '../map/label-order';
import type { LayerDef, PointsClusterOption } from './types';

/** Allowed range (inclusive) of `cluster.maxZoom`. */
export const CLUSTER_MAX_ZOOM_RANGE = { min: 0, max: 24 } as const;
/** Allowed range (inclusive) of `cluster.radiusPx`. */
export const CLUSTER_RADIUS_PX_RANGE = { min: 1, max: 200 } as const;

/** Ids of the companion layers a points layer may add next to `def.id`. Stable across style reloads. */
export const iconLayerId = (layerId: string): string => `${layerId}__icons`;
export const labelLayerId = (layerId: string): string => `${layerId}__labels`;
export const clusterLayerId = (layerId: string): string => `${layerId}__clusters`;
export const clusterCountLayerId = (layerId: string): string => `${layerId}__cluster-count`;

/** Image id of one mapped icon. */
export const iconImageId = (layerId: string, value: string): string => `cl-icon-${layerId}-${value}`;

/** Every layer id a def can own, whether or not it is on the map yet. */
export function ownedLayerIds(def: LayerDef): string[] {
  return [
    def.id,
    iconLayerId(def.id),
    labelLayerId(def.id),
    clusterLayerId(def.id),
    clusterCountLayerId(def.id),
  ];
}

/** Layer ids that react to clicks and hovers: the base layer, plus the cluster marker when clustering is on. */
export function interactiveIdsFor(def: LayerDef): string[] {
  return def.type === 'points' && def.cluster !== undefined ? [def.id, clusterLayerId(def.id)] : [def.id];
}

const inRange = (value: unknown, range: { min: number; max: number }): boolean =>
  typeof value === 'number' && Number.isFinite(value) && value >= range.min && value <= range.max;

/** One message per invalid cluster setting, each naming the layer and the setting. Empty when valid. */
export function clusterOptionIssues(layerId: string, cluster: PointsClusterOption | undefined): string[] {
  if (cluster === undefined) return [];
  const issues: string[] = [];
  if (!inRange(cluster.maxZoom, CLUSTER_MAX_ZOOM_RANGE)) {
    issues.push(
      `Layer "${layerId}" has invalid cluster.maxZoom ${String(cluster.maxZoom)}: expected a number from ${CLUSTER_MAX_ZOOM_RANGE.min} to ${CLUSTER_MAX_ZOOM_RANGE.max}`,
    );
  }
  if (!inRange(cluster.radiusPx, CLUSTER_RADIUS_PX_RANGE)) {
    issues.push(
      `Layer "${layerId}" has invalid cluster.radiusPx ${String(cluster.radiusPx)}: expected a number from ${CLUSTER_RADIUS_PX_RANGE.min} to ${CLUSTER_RADIUS_PX_RANGE.max}`,
    );
  }
  return issues;
}

/** True for a GeoJSON feature that MapLibre's cluster source produced to stand for several points. */
export const IS_CLUSTER: ExpressionSpecification = ['has', 'point_count'];
export const IS_NOT_CLUSTER: ExpressionSpecification = ['!', IS_CLUSTER];

/** The property value as text, so a numeric property can match a string key. */
export const valueAsText = (property: string): ExpressionSpecification => [
  'to-string',
  ['coalesce', ['get', property], ''],
];

/** `icon-image` expression: the image id for each mapped value, nothing for any other value. */
export function iconImageExpression(
  property: string,
  imageIdsByValue: Readonly<Record<string, string>>,
): ExpressionSpecification {
  const expr: unknown[] = ['match', valueAsText(property)];
  for (const [value, id] of Object.entries(imageIdsByValue)) expr.push(value, id);
  expr.push('');
  return expr as ExpressionSpecification;
}

/** Opacity expression: `whenMapped` for the listed values, `otherwise` for every other feature. */
export function mappedValueOpacity(
  property: string,
  values: readonly string[],
  whenMapped: number,
  otherwise: number,
): ExpressionSpecification | number {
  if (values.length === 0) return otherwise;
  return ['match', valueAsText(property), [...values], whenMapped, otherwise];
}

/** Image ids the Shell registers for the cluster marker ornament, one per theme. */
export const CLUSTER_MARKER_IMAGE_IDS: readonly string[] = [
  ornamentImageId('light', 'clusterMarker'),
  ornamentImageId('night', 'clusterMarker'),
];
