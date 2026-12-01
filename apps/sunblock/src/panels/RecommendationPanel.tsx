import type { ReactElement } from 'react';
import type { PanelProps } from '@cartolage/skeleton';
import type { TractItem } from '../adapters/tract-item';
import { tractLabel } from '../adapters/tract-item';

/** Shows the selected tract's recommendation and its one-line reason. */
export function RecommendationPanel({ selected }: PanelProps<TractItem>): ReactElement {
  if (selected === null) {
    return (
      <section aria-label="Recommendation">
        <h3>Recommendation</h3>
        <p>No tract is selected. Select a tract on the map or in the ranked list to see its recommendation.</p>
      </section>
    );
  }

  const tract = selected.item;
  return (
    <section aria-label="Recommendation" aria-live="polite">
      <h3>Recommendation</h3>
      <p>{tractLabel(tract)}</p>
      <p>
        <strong>{tract.recommendation_type ?? 'Not enough data'}</strong>
      </p>
      <p>{tract.recommendation_reason ?? ''}</p>
    </section>
  );
}
