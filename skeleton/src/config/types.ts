import type { ComponentType } from 'react';
import type { AreaQuery, LngLat } from '../area/index';
import type { DataAdapter } from '../adapters/index';
import type { LayerDef } from '../layers/index';
import type { ScoredItem, ScoringModel } from '../scoring/index';
import type { DeepPartial, DesignTokens } from '../ui/index';

export interface PanelProps<F> {
  selected: ScoredItem<F> | null;
  items: ScoredItem<F>[];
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
  toItem: (feature: GeoJSON.Feature) => F;
  collection: { bucketLabels: string[] };
  demoBannerText: string;
  theme?: DeepPartial<DesignTokens>;
  panels?: Record<string, ComponentType<PanelProps<F>>>;
  /** Generic control rendered in the side panel with the current runtime area. */
  controls?: ComponentType<{ area: AreaQuery; setArea: (next: AreaQuery) => void }>;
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
