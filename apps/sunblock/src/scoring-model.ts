import type { ScoringModel } from '@cartolage/skeleton';
import type { TractItem } from './adapters/tract-item';
import { canopyGapOf } from './recommendation/canopy-gap';

export const sunblockScoringModel: ScoringModel<TractItem> = {
  id: 'sunblock-priority',
  factors: [
    {
      id: 'income',
      label: 'Per-capita income',
      value: (t) => t.income_per_capita,
      direction: 'lower-is-better',
      normalize: 'minmax',
      defaultWeight: 1,
    },
    {
      id: 'bipoc',
      label: "% people of color (city 'minority' field)",
      value: (t) => t.bipoc_pct,
      direction: 'higher-is-better',
      normalize: 'minmax',
      defaultWeight: 1,
    },
    {
      id: 'canopyGap',
      label: 'Canopy gap',
      value: (t) => (t.canopy_pct == null ? null : canopyGapOf(t.canopy_pct)),
      direction: 'higher-is-better',
      normalize: 'minmax',
      defaultWeight: 1,
    },
    {
      id: 'solarOpportunity',
      label: 'Solar opportunity (relative 0-100 index)',
      value: (t) => t.solar_opportunity,
      direction: 'higher-is-better',
      normalize: 'minmax',
      defaultWeight: 1,
    },
  ],
};
