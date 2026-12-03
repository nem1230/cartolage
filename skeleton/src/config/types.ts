import type { ComponentType } from 'react';
import type { AreaQuery, LngLat } from '../area/index';
import type { DataAdapter } from '../adapters/index';
import type { LayerDef } from '../layers/index';
import type { ScoredItem, ScoringModel } from '../scoring/index';
import type { MapOverlayBuilder } from '../map/index';
import type { DeepPartial, DesignTokens, OrnamentSets, RowActionProps, ThemeOverridesByMode } from '../ui/index';

export interface PanelProps<F> {
  selected: ScoredItem<F> | null;
  items: ScoredItem<F>[];
}

/** A `config.panels` entry with display options. The plain component form still works. */
export interface PanelSpec<F> {
  component: ComponentType<PanelProps<F>>;
  /** Card title. Defaults to the panels key. */
  title?: string;
  /** Card starts collapsed (the user's toggle still wins afterwards). */
  defaultCollapsed?: boolean;
  /** When it returns false the whole Card/section is omitted (no empty Card). */
  visible?: (props: PanelProps<F>) => boolean;
}

/** One `config.panels` value: a component (titled with its key) or a `PanelSpec`. */
export type PanelEntry<F> = ComponentType<PanelProps<F>> | PanelSpec<F>;

/** Sections the side panel draws itself, in their default order. */
export type BuiltinSectionId = 'controls' | 'weights' | 'ranking' | 'why';

/**
 * Side-panel layout. Every field is optional; without `layout` the panel keeps its default order:
 * built-ins (controls, weights, ranking, why), then `panels` in key order.
 */
export interface LayoutConfig {
  /**
   * Built-in ids and `panels` keys, first to last. Sections not listed follow the listed ones in the
   * default order.
   */
  order?: readonly string[];
  /** Built-in sections to omit. Hiding `ranking` also hides the load, error, and empty status. */
  hide?: readonly BuiltinSectionId[];
  /** New titles for built-in sections. Defaults: "Area", "Weights", "Ranking", "Why ranked". */
  titles?: Partial<Record<BuiltinSectionId, string>>;
  /** Built-in sections whose Card starts collapsed. */
  collapsed?: readonly BuiltinSectionId[];
}

export interface AppConfig<F> {
  id: string;
  title: string;
  initialArea: AreaQuery;
  initialCenter: LngLat;
  /** Defaults to 10 when omitted. */
  initialZoom?: number;
  adapters: DataAdapter[];
  layers: LayerDef[];
  scoring: ScoringModel<F>;
  getItemId: (item: F) => string;
  /** Human-readable label for an item. Defaults to `getItemId`. */
  getItemLabel?: (item: F) => string;
  /**
   * Text for the map tooltip of an item. Omit it to show no tooltip. An empty string, or a callback
   * that throws, shows no tooltip for that item.
   */
  getItemTooltip?: (item: F) => string;
  toItem: (feature: GeoJSON.Feature) => F;
  collection: { bucketLabels: string[] };
  demoBannerText: string;
  /** Token overrides applied to both Themes. */
  theme?: DeepPartial<DesignTokens>;
  /** Token overrides for one Theme, merged after `theme`. */
  themeByMode?: ThemeOverridesByMode;
  /** Per-theme ornament overrides by role. Omitted roles use the skeleton defaults. */
  ornaments?: Partial<OrnamentSets>;
  /**
   * Extra map sources, layers and images, rebuilt when the ranked items or the Theme change, or
   * when the callback's optional `subscribe` reports a change. Mounted below the basemap labels and
   * above the data layers. Omit it for no overlay.
   */
  mapOverlay?: MapOverlayBuilder<F>;
  /** App panels by key. A component is titled with its key; a `PanelSpec` may set its own title. */
  panels?: Record<string, PanelEntry<F>>;
  /** Order, titles, collapsed state, and visibility of the side-panel sections. */
  layout?: LayoutConfig;
  /** Generic control rendered in the side panel with the current runtime area. */
  controls?: ComponentType<{ area: AreaQuery; setArea: (next: AreaQuery) => void }>;
  /**
   * Generic row-action slot: a component rendered at the end of every ranked-list row, after the
   * score, with the row's item and whether it is selected. Clicks and keys inside it do not select
   * the row. Omit it and the rows render as they do without the slot.
   */
  rowActions?: ComponentType<RowActionProps<F>>;
}

export class ConfigError extends Error {
  readonly code = 'CONFIG_INVALID';
  readonly issues: string[];

  constructor(issues: string[]) {
    super(`Invalid app config:\n- ${issues.join('\n- ')}`);
    this.name = 'ConfigError';
    this.issues = issues;
  }
}
