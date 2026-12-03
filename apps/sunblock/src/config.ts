import { defineApp } from '@cartolage/skeleton';
import type { LayerDef, LngLat } from '@cartolage/skeleton';
import { createSunblockAdapter } from './adapters/sunblock-adapter';
import { toTractItem, tractLabel } from './adapters/tract-item';
import type { TractItem } from './adapters/tract-item';
import { AboutDrawer } from './panels/AboutDrawer';
import { CitySummaryPanel } from './panels/CitySummaryPanel';
import { RecommendationPanel } from './panels/RecommendationPanel';
import { ShortlistPanel } from './panels/ShortlistPanel';
import { sunblockScoringModel } from './scoring-model';
import { THEME_BY_MODE } from './theme-override';

/** Fixed scale for the live priority layer (scores are 0-100). */
export const PRIORITY_RANGE = { min: 0, max: 100 } as const;

const PHOENIX_CENTER: LngLat = [-112.074, 33.4484];

const adapter = createSunblockAdapter(sunblockScoringModel);

const layers: LayerDef[] = [
  {
    id: 'priority-score',
    source: adapter.id,
    type: 'runtime-value',
    palette: 'warmSand',
    range: { ...PRIORITY_RANGE },
    legend: { title: 'Priority score' },
    visibleByDefault: true,
  },
  {
    id: 'tree-canopy',
    source: adapter.id,
    type: 'choropleth',
    property: 'canopy_pct',
    palette: 'greens',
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
    legendOrnament: false,
    visibleByDefault: false,
  },
  {
    id: 'people-of-color',
    source: adapter.id,
    type: 'choropleth',
    property: 'bipoc_pct',
    palette: 'cividis',
    legend: { title: "% people of color (city 'minority' field)" },
    legendOrnament: false,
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

/**
 * Tooltip text: the tract label, plus the priority score (one decimal) once scored. Text only; no
 * demographic values, no causal wording.
 */
export function tractTooltip(t: TractItem): string {
  const label = tractLabel(t);
  const score = t.priority_score;
  return typeof score === 'number' && Number.isFinite(score)
    ? `${label}: priority score ${score.toFixed(1)}`
    : label;
}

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
  getItemTooltip: tractTooltip,
  themeByMode: THEME_BY_MODE,
  toItem: toTractItem,
  collection: { bucketLabels: ['Phase 1', 'Phase 2', 'Phase 3'] },
  demoBannerText: 'Demo data in use.',
  panels: {
    'City summary': CitySummaryPanel,
    recommendation: { component: RecommendationPanel, title: 'Recommendation' },
    shortlist: { component: ShortlistPanel, title: 'Shortlist' },
    // Not collapsed: the panel has its own show/hide button, so one click opens the details.
    about: { component: AboutDrawer, title: 'About the data' },
  },
  // The recommendation card leads and holds the score weights, so the built-in Weights section is
  // hidden. "Why ranked" starts collapsed: the Score_Receipt in the recommendation card shows the
  // same per-factor points.
  layout: {
    order: ['recommendation', 'ranking', 'City summary', 'why', 'shortlist', 'about'],
    hide: ['weights'],
    collapsed: ['why'],
  },
});

export default config;
