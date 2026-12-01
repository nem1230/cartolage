import { defineApp } from '@cartolage/skeleton';
import type { LayerDef, LngLat } from '@cartolage/skeleton';
import { createSunblockAdapter } from './adapters/sunblock-adapter';
import { toTractItem, tractLabel } from './adapters/tract-item';
import type { TractItem } from './adapters/tract-item';
import { AboutDrawer } from './panels/AboutDrawer';
import { RecommendationPanel } from './panels/RecommendationPanel';
import { ShortlistPanel } from './panels/ShortlistPanel';
import { sunblockScoringModel } from './scoring-model';

/** Fixed scale for the live priority layer (scores are 0-100). */
export const PRIORITY_RANGE = { min: 0, max: 100 } as const;

const PHOENIX_CENTER: LngLat = [-112.074, 33.4484];

const adapter = createSunblockAdapter(sunblockScoringModel);

const layers: LayerDef[] = [
  {
    id: 'priority-score',
    source: adapter.id,
    type: 'runtime-value',
    palette: 'viridis',
    range: { ...PRIORITY_RANGE },
    legend: { title: 'Priority score' },
    visibleByDefault: true,
  },
  {
    id: 'tree-canopy',
    source: adapter.id,
    type: 'choropleth',
    property: 'canopy_pct',
    palette: 'magma',
    legend: { title: 'Tree canopy percentage' },
    visibleByDefault: false,
  },
  {
    id: 'per-capita-income',
    source: adapter.id,
    type: 'choropleth',
    property: 'income_per_capita',
    palette: 'blues',
    legend: { title: 'Per-capita income' },
    visibleByDefault: false,
  },
  {
    id: 'people-of-color',
    source: adapter.id,
    type: 'choropleth',
    property: 'bipoc_pct',
    palette: 'cividis',
    legend: { title: "% people of color (city 'minority' field)" },
    visibleByDefault: false,
  },
  {
    id: 'solar-opportunity',
    source: adapter.id,
    type: 'choropleth',
    property: 'solar_opportunity',
    palette: 'oranges',
    legend: { title: 'Solar opportunity (relative 0-100 index)' },
    visibleByDefault: false,
  },
];

export const config = defineApp<TractItem>({
  id: 'sunblock',
  title: 'Sunblock',
  initialArea: { kind: 'radius', center: PHOENIX_CENTER, radius: 40, unit: 'mi' },
  initialCenter: PHOENIX_CENTER,
  initialZoom: 10,
  adapters: [adapter],
  layers,
  scoring: sunblockScoringModel,
  getItemId: (t) => t.id,
  getItemLabel: tractLabel,
  toItem: toTractItem,
  collection: { bucketLabels: ['Phase 1', 'Phase 2', 'Phase 3'] },
  demoBannerText: 'Demo data in use.',
  panels: {
    recommendation: RecommendationPanel,
    shortlist: ShortlistPanel,
    about: AboutDrawer,
  },
});

export default config;
