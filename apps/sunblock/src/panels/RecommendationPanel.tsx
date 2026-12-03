import type { ReactElement } from 'react';
import { ShellWeightControls } from '@cartolage/skeleton';
import type { PanelProps } from '@cartolage/skeleton';
import type { TractItem } from '../adapters/tract-item';
import { sunblockScoringModel } from '../scoring-model';
import { TractCard } from './TractCard';
/**
 * The Tract_Card for the selected tract (Score_Receipt first, then comparison bars), followed by
 * the score weights. Moving a weight re-scores every tract, so the receipt above updates at once.
 * The skeleton's "Why ranked" table stays in the side panel with the same values. The Card around
 * this panel carries the "Recommendation" title, so the panel adds no heading that repeats it.
 */
export function RecommendationPanel({ selected, items }: PanelProps<TractItem>): ReactElement {
  return (
    <section aria-label="Recommendation">
      {selected === null ? (
        <p>Select a tract on the map or in the ranking to see its recommendation and score breakdown.</p>
      ) : (
        <div aria-live="polite">
          <TractCard selected={selected} items={items} />
        </div>
      )}
      <div className="sb-weights">
        <h3 className="cl-subheading">Score weights</h3>
        <p className="cl-hint">Weights set each tract&apos;s priority score and the ranking.</p>
        <ShellWeightControls scoring={sunblockScoringModel} title="Score weights" />
      </div>
    </section>
  );
}
