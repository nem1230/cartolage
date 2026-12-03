/** Every place the Shell (or an app) can draw a themed decoration. Exactly these roles. */
export const ORNAMENT_ROLES = [
  'brandMark',
  'themeToggleIcon',
  'divider',
  'loader',
  'emptyState',
  'errorState',
  'legendSegment',
  'connectorPattern',
  'clusterMarker',
  'tooltipCap',
  'noDataHatch',
] as const;

export type OrnamentRole = (typeof ORNAMENT_ROLES)[number];

/** Name of the one accent custom property an ornament may use. Written by the Shell from the accent token. */
export const ORNAMENT_ACCENT_VAR = '--cl-ornament-accent';

/** Inline SVG markup, plus optional hints for ornaments that are rasterized onto the map. */
export interface OrnamentAsset {
  /**
   * Full `<svg ...>...</svg>` markup on a 24x24 grid. Uses `currentColor` plus at most one
   * accent through `var(--cl-ornament-accent, currentColor)`. No scripts or event handlers.
   */
  svg: string;
  /** Intended CSS pixel size when the asset is rasterized for the map. */
  mapSize?: { width: number; height: number };
}

/** Partial: an app supplies only the roles it wants to replace. */
export type OrnamentSet = Partial<Record<OrnamentRole, OrnamentAsset>>;

/** One set per Shell theme. */
export interface OrnamentSets {
  light: OrnamentSet;
  night: OrnamentSet;
}

/** A set with every role present. */
export type ResolvedOrnamentSet = Record<OrnamentRole, OrnamentAsset>;
